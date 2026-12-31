import { reader } from './content';

export async function getPublishedNews() {
  return (await reader.collections.news.all())
    .filter(({ entry }) => !entry.draft)
    .sort((a, b) => b.entry.announced.localeCompare(a.entry.announced) || a.slug.localeCompare(b.slug));
}
