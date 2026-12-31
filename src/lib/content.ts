/* =========================================================================
   Roadie · content access (Keystatic reader)
   Reads CMS content at build time (static site). Pages call these helpers.
   ========================================================================= */
import { BRAND_NAME } from '../config/brand';
import { createReader } from '@keystatic/core/reader';
import keystaticConfig from '../../keystatic.config';
import type { Lang } from '../i18n/ui';
import { isCourseId, type CourseId } from '../config/courses';
import type { ServiceId, ServiceInfoId } from '../data/services';
import Markdoc from '@markdoc/markdoc';

export const reader = createReader(process.cwd(), keystaticConfig);

function str(v: unknown, fb = ''): string {
  return typeof v === 'string' ? v : fb;
}

/* ---------------- guides ---------------- */
export interface GuideText {
  title: string;
  summary: string;
  eligibility: string;
  subtypes: string;
  documents: string;
  steps: string;
  watchout: string;
  notes: string;
}
export interface Guide {
  slug: string;
  category: string;
  order: number;
  lastReviewed: string | null;
  en: GuideText;
  ko: GuideText;
  my: GuideText;
}

function guideText(o: any): GuideText {
  o = o ?? {};
  return {
    title: str(o.title),
    summary: str(o.summary),
    eligibility: str(o.eligibility),
    subtypes: str(o.subtypes),
    documents: str(o.documents),
    steps: str(o.steps),
    watchout: str(o.watchout),
    notes: str(o.notes),
  };
}

function toGuide(slug: string, entry: any): Guide {
  return {
    slug,
    category: str(entry?.category, 'visa'),
    order: typeof entry?.order === 'number' ? entry.order : 99,
    lastReviewed: entry?.lastReviewed ?? null,
    en: guideText(entry?.en),
    ko: guideText(entry?.ko),
    my: guideText(entry?.my),
  };
}

export async function getGuides(): Promise<Guide[]> {
  const list = await reader.collections.guides.all();
  return list.map((e: any) => toGuide(e.slug, e.entry)).sort((a, b) => a.order - b.order);
}

export async function getGuide(slug: string): Promise<Guide | null> {
  const entry = await reader.collections.guides.read(slug);
  return entry ? toGuide(slug, entry) : null;
}

/** Active-language text, falling back to EN when a language is empty (e.g. MY not yet translated). */
export function pickGuide(g: Guide, lang: Lang): GuideText {
  const text = g[lang];
  return text && text.title ? text : g.en;
}

/** Visa code from a guide slug: "d2-student-visa" -> "D-2", "e9-employment" -> "E-9". null if not visa-style. */
export function visaCode(slug: string): string | null {
  const m = slug.match(/^([a-z])(\d+)(?:-(\d+))?/i);
  return m ? [m[1].toUpperCase(), m[2], m[3]].filter(Boolean).join('-') : null;
}

/* ---------------- service information ---------------- */
export interface LocalizedText {
  en: string;
  ko: string;
  my: string;
}

export type ServiceContentSectionVariant =
  | 'standard'
  | 'overview'
  | 'timeline'
  | 'optional'
  | 'warning'
  | 'sources';

export type ServiceContentAudience =
  | 'none'
  | 'general'
  | 'student'
  | 'worker'
  | 'ifApplicable'
  | 'warning'
  | 'official';

export type ServiceContentEvidenceLevel = 'general' | 'official';

export interface ServiceContentDetail {
  title: LocalizedText;
  body: LocalizedText;
}

export interface ServiceContentSource {
  label: LocalizedText;
  href: string;
}

export interface ServiceContentItem {
  icon: string;
  audience: ServiceContentAudience;
  evidenceLevel: ServiceContentEvidenceLevel;
  title: LocalizedText;
  body: LocalizedText;
  prepare: LocalizedText[];
  steps: LocalizedText[];
  checklist: LocalizedText[];
  doneWhen: LocalizedText;
  details: ServiceContentDetail;
  messageTemplate: LocalizedText;
  sources: ServiceContentSource[];
  jumpTo: string;
  href: string;
}

export interface ServiceContentSection {
  id: string;
  variant: ServiceContentSectionVariant;
  icon: string;
  title: LocalizedText;
  intro: LocalizedText;
  items: ServiceContentItem[];
}

export interface ServiceContent {
  lastReviewed: string | null;
  title: LocalizedText;
  description: LocalizedText;
  sections: ServiceContentSection[];
}

function localizedText(value: any): LocalizedText {
  return {
    en: str(value?.en),
    ko: str(value?.ko),
    my: str(value?.my),
  };
}

function toServiceContentItem(
  item: any,
  sectionLabel: string,
  itemIndex: number,
  enforceEvidence: boolean
): ServiceContentItem {
  const messageTemplate = localizedText(item?.messageTemplate);
  const sources = (Array.isArray(item?.sources) ? item.sources : [])
    .map((source: any) => ({
      label: localizedText(source?.label),
      href: str(source?.href),
    }))
    .filter((source: ServiceContentSource) => source.href);
  const href = str(item?.href);
  // Older flat information pages predate evidence classification. Detailed
  // sections opt into the stricter contract by providing a stable section ID.
  const evidenceLevel = (
    enforceEvidence ? str(item?.evidenceLevel, 'official') : 'general'
  ) as ServiceContentEvidenceLevel;
  const itemLabel = `${sectionLabel || 'unnamed section'} item ${itemIndex + 1}`;

  if (Object.values(messageTemplate).some(Boolean) && !messageTemplate.ko) {
    throw new Error(
      `Service information ${itemLabel} has a copyable message but no Korean version. Add messageTemplate.ko.`
    );
  }
  if (evidenceLevel === 'official' && sources.length === 0 && !href) {
    throw new Error(
      `Service information ${itemLabel} is marked as an official/legal claim but has no official source.`
    );
  }

  return {
    icon: str(item?.icon, 'check'),
    audience: str(item?.audience, 'none') as ServiceContentAudience,
    evidenceLevel,
    title: localizedText(item?.title),
    body: localizedText(item?.body),
    prepare: localizedTextList(item?.prepare),
    steps: localizedTextList(item?.steps),
    checklist: localizedTextList(item?.checklist),
    doneWhen: localizedText(item?.doneWhen),
    details: {
      title: localizedText(item?.details?.title),
      body: localizedText(item?.details?.body),
    },
    messageTemplate,
    sources,
    jumpTo: str(item?.jumpTo),
    href,
  };
}

function toServiceContent(entry: any): ServiceContent {
  const sections = Array.isArray(entry?.sections) ? entry.sections : [];
  const parsedSections = sections.map((section: any, sectionIndex: number) => {
    const id = str(section?.id);
    return {
      id,
      variant: str(section?.variant, 'standard') as ServiceContentSectionVariant,
      icon: str(section?.icon, 'list'),
      title: localizedText(section?.title),
      intro: localizedText(section?.intro),
      items: (Array.isArray(section?.items) ? section.items : []).map((item: any, itemIndex: number) =>
        toServiceContentItem(item, id || `section ${sectionIndex + 1}`, itemIndex, Boolean(id))
      ),
    };
  });

  const stableIds = new Set<string>();
  for (const section of parsedSections) {
    if (!section.id) continue;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(section.id)) {
      throw new Error(
        `Service information section id "${section.id}" must use lowercase letters, numbers, and single hyphens.`
      );
    }
    if (stableIds.has(section.id)) {
      throw new Error(`Service information section id "${section.id}" is duplicated.`);
    }
    stableIds.add(section.id);
  }
  for (const section of parsedSections) {
    for (const item of section.items) {
      if (item.jumpTo && !stableIds.has(item.jumpTo)) {
        throw new Error(
          `Service information jump target "${item.jumpTo}" does not match an existing stable section id.`
        );
      }
    }
  }

  return {
    lastReviewed: entry?.lastReviewed ?? null,
    title: localizedText(entry?.title),
    description: localizedText(entry?.description),
    sections: parsedSections,
  };
}

export async function getServiceContent(id: ServiceInfoId): Promise<ServiceContent | null> {
  const entry = await reader.collections.guideInformation.read(id);
  return entry ? toServiceContent(entry) : null;
}

export async function getServiceContents(): Promise<Record<ServiceInfoId, ServiceContent>> {
  const [
    resume,
    housing,
    workPay,
    healthcare,
    lifeAdmin,
    addressChangeAfterMoving,
    phoneSim,
    publicTransportation,
    emergencyNumbers,
    studentPartTimeWorkPermit,
    findPartTimeJobsSafely,
    minimumWageSalaryCheck,
    employmentContractBasics,
  ] = await Promise.all([
    getServiceContent('resume'),
    getServiceContent('housing'),
    getServiceContent('work-pay'),
    getServiceContent('healthcare'),
    getServiceContent('life-admin'),
    getServiceContent('address-change-after-moving'),
    getServiceContent('phone-sim'),
    getServiceContent('public-transportation'),
    getServiceContent('emergency-numbers'),
    getServiceContent('student-part-time-work-permit'),
    getServiceContent('find-part-time-jobs-safely'),
    getServiceContent('minimum-wage-salary-check'),
    getServiceContent('employment-contract-basics'),
  ]);
  if (
    !resume ||
    !housing ||
    !workPay ||
    !healthcare ||
    !lifeAdmin ||
    !addressChangeAfterMoving ||
    !phoneSim ||
    !publicTransportation ||
    !emergencyNumbers ||
    !studentPartTimeWorkPermit ||
    !findPartTimeJobsSafely ||
    !minimumWageSalaryCheck ||
    !employmentContractBasics
  ) {
    throw new Error('Information content is missing from src/content/services.');
  }
  return {
    resume,
    housing,
    'work-pay': workPay,
    healthcare,
    'life-admin': lifeAdmin,
    'address-change-after-moving': addressChangeAfterMoving,
    'phone-sim': phoneSim,
    'public-transportation': publicTransportation,
    'emergency-numbers': emergencyNumbers,
    'student-part-time-work-permit': studentPartTimeWorkPermit,
    'find-part-time-jobs-safely': findPartTimeJobsSafely,
    'minimum-wage-salary-check': minimumWageSalaryCheck,
    'employment-contract-basics': employmentContractBasics,
  };
}

/* ---------------- 1:1 service offers ---------------- */
export interface ServiceOfferDetail {
  title: LocalizedText;
  body: LocalizedText;
}

export interface ServiceOffer {
  title: LocalizedText;
  summary: LocalizedText;
  recommendedFor: LocalizedText[];
  included: ServiceOfferDetail[];
  process: ServiceOfferDetail[];
  deliverables: LocalizedText[];
  preparation: LocalizedText[];
}

function localizedTextList(value: unknown): LocalizedText[] {
  return Array.isArray(value) ? value.map(localizedText) : [];
}

function serviceOfferDetails(value: unknown): ServiceOfferDetail[] {
  if (!Array.isArray(value)) return [];
  return value.map((item: any) => ({
    title: localizedText(item?.title),
    body: localizedText(item?.body),
  }));
}

function toServiceOffer(entry: any): ServiceOffer {
  return {
    title: localizedText(entry?.title),
    summary: localizedText(entry?.summary),
    recommendedFor: localizedTextList(entry?.recommendedFor),
    included: serviceOfferDetails(entry?.included),
    process: serviceOfferDetails(entry?.process),
    deliverables: localizedTextList(entry?.deliverables),
    preparation: localizedTextList(entry?.preparation),
  };
}

export async function getServiceOffer(id: ServiceId): Promise<ServiceOffer | null> {
  let entry;
  switch (id) {
    case 'part-time-job':
      entry = await reader.singletons.partTimeJobServiceOffer.read();
      break;
    case 'career':
      entry = await reader.singletons.careerServiceOffer.read();
      break;
    case 'interview':
      entry = await reader.singletons.interviewServiceOffer.read();
      break;
    case 'portfolio':
      entry = await reader.singletons.portfolioServiceOffer.read();
      break;
    case 'housing':
      entry = await reader.singletons.housingServiceOffer.read();
      break;
    default:
      return assertNever(id);
  }
  return entry ? toServiceOffer(entry) : null;
}

export async function getServiceOffers(): Promise<Record<ServiceId, ServiceOffer>> {
  const [partTimeJob, career, interview, portfolio, housing] = await Promise.all([
    getServiceOffer('part-time-job'),
    getServiceOffer('career'),
    getServiceOffer('interview'),
    getServiceOffer('portfolio'),
    getServiceOffer('housing'),
  ]);
  if (!partTimeJob || !career || !interview || !portfolio || !housing) {
    throw new Error('Service offer content is missing from src/content/service-offers.');
  }
  return {
    'part-time-job': partTimeJob,
    career,
    interview,
    portfolio,
    housing,
  };
}

/* ---------------- reviews ---------------- */
export interface Review {
  slug: string;
  course: CourseId;
  displayName: string;
  order: number;
  en: string;
  ko: string;
  my: string;
}

export async function getReviews(): Promise<Review[]> {
  const list = await reader.collections.reviews.all();
  return list
    .filter((e: any) => !e.entry?.draft && e.entry?.consentConfirmed)
    .map((e: any) => ({
      slug: e.slug,
      course: e.entry?.course,
      displayName: str(e.entry?.displayName),
      order: typeof e.entry?.order === 'number' ? e.entry.order : 10,
      en: str(e.entry?.en?.quote).trim(),
      ko: str(e.entry?.ko?.quote).trim(),
      my: str(e.entry?.my?.quote).trim(),
    }))
    .filter((review: Review) =>
      isCourseId(review.course) &&
      Boolean(review.en || review.ko || review.my)
    )
    .sort((a: Review, b: Review) => a.order - b.order);
}

export const reviewCourseKey: Record<Review['course'], string> = {
  hangul: 'learn.hangul',
  topik: 'learn.topik',
  topik2: 'learn.topik2',
  speaking: 'learn.speaking',
};

/* ---------------- blog posts ---------------- */
export const POST_CATEGORIES = ['visa', 'jobs', 'study', 'korean', 'daily'] as const;
export type PostCategory = (typeof POST_CATEGORIES)[number];

export interface Post {
  slug: string;
  lang: Lang;
  category: PostCategory;
  headline: string;
  excerpt: string;
  author: string;
  publishedDate: string | null;
  lastReviewed: string | null;
  cover: string | null;
  coverAlt: string;
  draft: boolean;
}

function toPost(slug: string, e: any): Post {
  const category = POST_CATEGORIES.includes(e?.category) ? e.category : 'daily';
  return {
    slug,
    lang: (['en', 'ko', 'my'].includes(e?.lang) ? e.lang : 'my') as Lang,
    category,
    headline: str(e?.headline),
    excerpt: str(e?.excerpt),
    author: str(e?.author, BRAND_NAME),
    publishedDate: e?.publishedDate ?? null,
    lastReviewed: e?.lastReviewed ?? null,
    cover: typeof e?.cover === 'string' ? e.cover : null,
    coverAlt: str(e?.coverAlt),
    // Missing/invalid draft metadata fails closed so an incomplete entry is
    // never published by accident.
    draft: e?.draft !== false,
  };
}

// Drafts are previewable only in Astro dev. Every static build, including a
// local production build, excludes them and their routes.
const SHOW_DRAFTS = import.meta.env.DEV;

function comparePosts(a: Post, b: Post): number {
  return (
    (b.publishedDate ?? '').localeCompare(a.publishedDate ?? '') ||
    a.slug.localeCompare(b.slug)
  );
}

export async function getPosts(): Promise<Post[]> {
  const list = await reader.collections.posts.all();
  const posts = list.map((e: any) => toPost(e.slug, e.entry));
  return posts
    .filter((p) => SHOW_DRAFTS || !p.draft)
    .sort(comparePosts);
}

export async function getLatestPosts(limit = 3): Promise<Post[]> {
  const posts = await getPosts();
  return posts.slice(0, Math.max(0, limit));
}

function unwrapMarkdocArticle(html: string): string {
  const match = html.trim().match(/^<article>([\s\S]*)<\/article>$/);
  return match ? match[1].trim() : html.trim();
}

function htmlText(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isFaqHeading(headingHtml: string): boolean {
  return htmlText(headingHtml).replace(/[.:：]+$/g, '').toLowerCase() === 'faq';
}

function unwrapQuestionHtml(token: string): string {
  const heading = token.match(/^<h[34]\b[^>]*>([\s\S]*?)<\/h[34]>$/i);
  if (heading) return heading[1].trim();

  const strongParagraph = token.match(/^<p>\s*<(?:strong|b)>([\s\S]*?)<\/(?:strong|b)>\s*<\/p>$/i);
  return (strongParagraph ? strongParagraph[1] : token).trim();
}

function faqDetails(questionHtml: string, answerHtml: string): string {
  return [
    '<details class="blog-faq-item">',
    '<summary>',
    `<span class="blog-faq-question">${questionHtml}</span>`,
    '<span class="blog-faq-toggle" aria-hidden="true"></span>',
    '</summary>',
    `<div class="blog-faq-answer">${answerHtml.trim()}</div>`,
    '</details>',
  ].join('');
}

function transformFaqSection(sectionHtml: string): string {
  const questionRe = /<h[34]\b[^>]*>[\s\S]*?<\/h[34]>|<p>\s*<(?:strong|b)>[\s\S]*?<\/(?:strong|b)>\s*<\/p>/gi;
  const items: string[] = [];
  let intro = '';
  let questionHtml = '';
  let answerStart = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = questionRe.exec(sectionHtml)) !== null) {
    if (!questionHtml) {
      intro = sectionHtml.slice(0, match.index);
    } else {
      items.push(faqDetails(questionHtml, sectionHtml.slice(answerStart, match.index)));
    }

    questionHtml = unwrapQuestionHtml(match[0]);
    answerStart = match.index + match[0].length;
    lastIndex = answerStart;
  }

  if (!questionHtml) return sectionHtml;

  items.push(faqDetails(questionHtml, sectionHtml.slice(lastIndex)));
  return `${intro}<div class="blog-faq-list">${items.join('')}</div>`;
}

function enhanceFaqAccordions(html: string): string {
  const faqHeadingRe = /<h2\b[^>]*>[\s\S]*?<\/h2>/gi;
  let output = '';
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = faqHeadingRe.exec(html)) !== null) {
    if (!isFaqHeading(match[0])) continue;

    const headingStart = match.index;
    const headingEnd = headingStart + match[0].length;
    const nextHeading = html.slice(headingEnd).search(/<h2\b[^>]*>/i);
    const sectionEnd = nextHeading === -1 ? html.length : headingEnd + nextHeading;

    output += html.slice(cursor, headingEnd);
    output += transformFaqSection(html.slice(headingEnd, sectionEnd));
    cursor = sectionEnd;
    faqHeadingRe.lastIndex = sectionEnd;
  }

  return output + html.slice(cursor);
}

export async function getPost(slug: string): Promise<{ meta: Post; bodyHtml: string } | null> {
  const entry = await reader.collections.posts.read(slug);
  if (!entry) return null;
  const meta = toPost(slug, entry);
  if (!SHOW_DRAFTS && meta.draft) return null;

  let bodyHtml = '';
  try {
    const { node } = await (entry as any).body();
    const validationErrors = Markdoc.validate(node).filter(({ error }) =>
      error.level === 'error' || error.level === 'critical'
    );
    if (validationErrors.length > 0) {
      const details = validationErrors
        .map(({ error, lines }) => `${error.message}${lines.length ? ` (line ${lines.join(', ')})` : ''}`)
        .join('; ');
      throw new Error(details);
    }
    bodyHtml = enhanceFaqAccordions(unwrapMarkdocArticle(Markdoc.renderers.html(Markdoc.transform(node))));
  } catch (err) {
    if (!meta.draft) {
      throw new Error(`Published blog post "${slug}" could not be rendered.`, { cause: err });
    }
    console.warn('[getPost] draft body render failed for', slug, err);
  }

  if (!meta.draft && !bodyHtml) {
    throw new Error(`Published blog post "${slug}" has an empty body.`);
  }
  return { meta, bodyHtml };
}
