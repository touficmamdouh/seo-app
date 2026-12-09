function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text != null) n.textContent = text;
  return n;
}

export function buildProjectCard(project, isActive, { onOpen, onDelete }) {
  const card = el('div', `p-4 rounded-xl border ${isActive ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 ring-2 ring-blue-100 dark:ring-blue-900' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-blue-300 hover:shadow-md'} cursor-pointer transition-all duration-200 flex justify-between items-center group`);
  card.setAttribute('role', 'button');
  card.setAttribute('tabindex', '0');

  const left = el('div');
  const title = el('h4', 'font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2 text-base');
  const icon = el('i', `fas fa-folder text-${isActive ? 'blue' : 'slate'}-400`);
  title.append(icon, document.createTextNode(project.projectName || 'مشروع بدون اسم'));
  const meta = el('p', 'text-xs text-slate-500 dark:text-slate-400 mt-2 font-semibold flex items-center gap-1');
  const keyIcon = el('i', 'fas fa-key text-slate-400');
  meta.append(keyIcon, document.createTextNode(`${project.keywords ? project.keywords.length : 0} كلمات مستهدفة`));
  left.append(title, meta);

  const del = el('button', `text-slate-300 hover:text-rose-600 transition p-2 rounded-full hover:bg-rose-50 dark:hover:bg-rose-950/50 ${isActive ? '' : 'opacity-0 group-hover:opacity-100'}`);
  del.type = 'button';
  del.title = 'حذف المشروع';
  del.setAttribute('aria-label', `حذف المشروع ${project.projectName || ''}`);
  const trash = el('i', 'fas fa-trash');
  del.appendChild(trash);
  del.addEventListener('click', (e) => { e.stopPropagation(); onDelete(project.id); });

  card.append(left, del);
  card.addEventListener('click', () => onOpen(project.id));
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(project.id); } });
  return card;
}

export function renderProjectsList(container, projects, activeId, callbacks) {
  container.replaceChildren();
  if (!projects.length) {
    container.appendChild(el('p', 'text-slate-400 col-span-2 text-center py-8', 'لا توجد مشاريع محفوظة بعد.'));
    return;
  }
  projects.forEach((p) => container.appendChild(buildProjectCard(p, p.id === activeId, callbacks)));
}
