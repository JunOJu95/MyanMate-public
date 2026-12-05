import { t, isLang, defaultLang } from '../i18n/ui';
import { isCourseId } from '../config/courses';

const summary = document.querySelector<HTMLElement>('#apply-course-summary');
const courseText = summary?.querySelector<HTMLElement>('[data-selected-course]');
const trackText = summary?.querySelector<HTMLElement>('[data-selected-track]');
const params = new URLSearchParams(location.search);
const course = params.get('course');
const track = params.get('track');

if (summary && courseText && trackText && isCourseId(course)) {
  const render = () => {
    const current = document.documentElement.lang;
    const lang = isLang(current) ? current : defaultLang;
    courseText.textContent = t(`learn.${course}`, lang);
    if (course === 'speaking' && (track === 'moe' || track === 'jun-ho')) {
      trackText.textContent = t(track === 'moe' ? 'apply.trackMoe' : 'apply.trackJunHo', lang);
      trackText.hidden = false;
    }
  };
  render();
  summary.hidden = false;
  document.addEventListener('mm:langchange', render);
}
