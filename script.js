const STORAGE_KEY = "idea-drop-whiteboards-v2";
const OLD_KEY = "idea-drop-groups-v1";
const COLORS = ["#fff0a8", "#ffd0cf", "#c9e8f5", "#ddd4f5", "#ccebd9", "#ffd8ae"];
const ITEM_SIZES = { note: { w: 320, h: 390 }, map: { w: 440, h: 350 }, venn: { w: 420, h: 320 }, flow: { w: 380, h: 390 } };

let projects = loadProjects();
let activeId = null;
let searchTerm = "";
let selectedColor = COLORS[0];
let projectSort = "recent";
const noteViews = new Map();

const $ = selector => document.querySelector(selector);
const homeView = $("#homeView");
const boardView = $("#boardView");
const canvas = $("#canvas");
const canvasSpace = $("#canvasSpace");
const canvasShell = $("#canvasShell");
const searchInput = $("#searchInput");
const suggestions = $("#searchSuggestions");

function id() { return crypto.randomUUID(); }
function now() { return Date.now(); }
function makeIdea(text) { return { id: id(), text, importance: 1, createdAt: now() }; }
function makeProject(name) { const time = now(); return { id: id(), name, createdAt: time, updatedAt: time, width: 2400, height: 1600, zoom: 1, items: [] }; }

function loadProjects() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return normalizeProjects(JSON.parse(saved));
    const old = localStorage.getItem(OLD_KEY);
    if (old) {
      const project = makeProject("My first project");
      JSON.parse(old).forEach((group, index) => project.items.push({ id: group.id || id(), type: "note", title: group.name, color: group.color || COLORS[index % COLORS.length], x: 100 + (index % 3) * 370, y: 120 + Math.floor(index / 3) * 440, ideas: (group.ideas || []).map(idea => typeof idea === "string" ? makeIdea(idea) : idea) }));
      return [project];
    }
    return [makeDemoProject()];
  } catch { return [makeDemoProject()]; }
}

function makeDemoProject() {
  const project = makeProject("School festival plan");
  project.items = [
    { id: id(), type: "note", title: "Things to organize", color: COLORS[0], x: 110, y: 130, ideas: [makeIdea("Choose a theme"), makeIdea("Ask for volunteers")] },
    { id: id(), type: "map", x: 520, y: 180, center: "Festival", bubbles: ["Food", "Music", "Games"] }
  ];
  return project;
}

function normalizeProjects(list) {
  return list.map(project => ({ ...project, width: project.width || 2400, height: project.height || 1600, zoom: project.zoom || 1, items: (project.items || []).map(item => ({ ...item, ideas: item.type === "note" ? (item.ideas || []).map(idea => typeof idea === "string" ? makeIdea(idea) : { ...idea, importance: idea.importance ?? 1 }) : undefined })) }));
}

function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(projects)); }
function activeProject() { return projects.find(project => project.id === activeId); }

function renderHome() {
  homeView.hidden = false; boardView.hidden = true;
  searchInput.placeholder = "Search whiteboards...";
  const matches = projects.filter(project => project.name.toLowerCase().includes(searchTerm.toLowerCase()));
  matches.sort((a, b) => projectSort === "az" ? a.name.localeCompare(b.name) : projectSort === "oldest" ? a.updatedAt - b.updatedAt : b.updatedAt - a.updatedAt);
  suggestions.replaceChildren(...projects.map(project => Object.assign(document.createElement("option"), { value: project.name })));
  const grid = $("#projectGrid"); grid.replaceChildren();
  if (!matches.length) { grid.innerHTML = `<div class="empty-state"><strong>No whiteboards found.</strong><span>Try another search or create a new one.</span></div>`; return; }
  matches.forEach(project => {
    const card = document.createElement("article"); card.className = "project-card"; card.tabIndex = 0;
    const noteCount = project.items.filter(item => item.type === "note").length;
    const visualCount = project.items.filter(item => item.type !== "note").length;
    card.innerHTML = `<div class="project-preview"><span></span><span></span><span></span></div><div class="project-meta"><div><h3></h3><p>${noteCount} group${noteCount === 1 ? "" : "s"} · ${visualCount} visual${visualCount === 1 ? "" : "s"}</p></div><button type="button" aria-label="Delete whiteboard">×</button></div>`;
    card.querySelector("h3").textContent = project.name;
    const open = () => openProject(project.id);
    card.addEventListener("click", event => { if (!event.target.closest("button")) open(); });
    card.addEventListener("keydown", event => { if (event.key === "Enter") open(); });
    card.querySelector("button").addEventListener("click", () => { if (confirm(`Delete “${project.name}”?`)) { projects = projects.filter(item => item.id !== project.id); save(); renderHome(); } });
    grid.append(card);
  });
}

function openProject(projectId) {
  activeId = projectId; searchTerm = ""; searchInput.value = "";
  const project = activeProject(); project.updatedAt = now(); save();
  homeView.hidden = true; boardView.hidden = false;
  $("#mainAddButton").innerHTML = '<span aria-hidden="true">＋</span> Add group';
  $("#boardName").textContent = project.name;
  searchInput.placeholder = "Search groups and ideas...";
  renderBoard();
  requestAnimationFrame(() => { canvasShell.scrollLeft = 40; canvasShell.scrollTop = 40; });
}

function renderBoard() {
  const project = activeProject(); if (!project) return renderHome();
  applyZoom(project); canvas.replaceChildren();
  const names = project.items.filter(item => item.type === "note").map(item => item.title);
  suggestions.replaceChildren(...names.map(name => Object.assign(document.createElement("option"), { value: name })));
  project.items.forEach(item => {
    const haystack = item.type === "note" ? `${item.title} ${(item.ideas || []).map(idea => idea.text).join(" ")}`
      : item.type === "map" ? `${item.center} ${(item.bubbles || []).join(" ")}`
      : item.type === "venn" ? `${item.left} ${item.right} ${item.overlap}`
      : (item.steps || []).join(" ");
    const element = item.type === "note" ? renderNote(item, project) : item.type === "map" ? renderMap(item, project) : item.type === "venn" ? renderVenn(item, project) : renderFlow(item, project);
    if (searchTerm && !haystack.toLowerCase().includes(searchTerm.toLowerCase())) element.classList.add("search-dimmed");
    canvas.append(element);
    makeDraggable(element, item, project);
  });
}

function applyZoom(project) {
  canvas.style.width = `${project.width}px`; canvas.style.height = `${project.height}px`;
  canvas.style.transform = `scale(${project.zoom})`;
  canvasSpace.style.width = `${project.width * project.zoom}px`; canvasSpace.style.height = `${project.height * project.zoom}px`;
  $("#zoomLevel").textContent = `${Math.round(project.zoom * 100)}%`;
}

function renderNote(note, project) {
  const el = $("#noteTemplate").content.firstElementChild.cloneNode(true);
  place(el, note); el.style.setProperty("--note", note.color); el.dataset.id = note.id;
  el.querySelector(".note-title").textContent = note.title;
  el.querySelector(".idea-count").textContent = `${note.ideas.length} idea${note.ideas.length === 1 ? "" : "s"}`;
  const view = noteViews.get(note.id) || { query: "", sort: "manual" };
  const search = el.querySelector(".note-search input"); const sort = el.querySelector(".idea-sort");
  search.value = view.query; sort.value = view.sort;
  let ideas = note.ideas.filter(idea => idea.text.toLowerCase().includes(view.query.toLowerCase())).slice();
  if (view.sort === "importance") ideas.sort((a, b) => b.importance - a.importance);
  if (view.sort === "az") ideas.sort((a, b) => a.text.localeCompare(b.text));
  if (view.sort === "recent") ideas.sort((a, b) => b.createdAt - a.createdAt);
  const list = el.querySelector(".idea-list");
  ideas.forEach(idea => {
    const li = document.createElement("li"); li.className = `idea-item importance-${idea.importance}`;
    const priority = document.createElement("button"); priority.className = "importance-button"; priority.type = "button"; priority.textContent = idea.importance === 2 ? "★" : idea.importance === 0 ? "↓" : "☆"; priority.title = "Change importance";
    priority.addEventListener("click", () => { idea.importance = (idea.importance + 1) % 3; project.updatedAt = now(); save(); renderBoard(); });
    const text = document.createElement("span"); text.textContent = idea.text;
    const remove = document.createElement("button"); remove.className = "delete-idea"; remove.type = "button"; remove.textContent = "×"; remove.setAttribute("aria-label", `Delete ${idea.text}`);
    remove.addEventListener("click", () => { note.ideas = note.ideas.filter(entry => entry.id !== idea.id); save(); renderBoard(); });
    li.append(priority, text, remove); list.append(li);
  });
  if (!ideas.length && view.query) list.innerHTML = `<li class="no-ideas">No matching ideas</li>`;
  search.addEventListener("input", event => { noteViews.set(note.id, { ...view, query: event.target.value }); renderBoard(); requestAnimationFrame(() => canvas.querySelector(`[data-id="${note.id}"] .note-search input`)?.focus()); });
  sort.addEventListener("change", event => { noteViews.set(note.id, { ...view, sort: event.target.value }); renderBoard(); });
  el.querySelector(".idea-form").addEventListener("submit", event => { event.preventDefault(); const input = event.currentTarget.querySelector("input"); const text = input.value.trim(); if (text) { note.ideas.push(makeIdea(text)); project.updatedAt = now(); save(); renderBoard(); } });
  el.querySelector(".delete-item").addEventListener("click", () => removeItem(note, project));
  return el;
}

function renderMap(map, project) {
  const el = $("#mapTemplate").content.firstElementChild.cloneNode(true); place(el, map); el.dataset.id = map.id;
  const center = el.querySelector(".center-bubble"); center.value = map.center;
  center.addEventListener("change", () => { map.center = center.value.trim() || "Main idea"; save(); });
  const children = el.querySelector(".bubble-children");
  map.bubbles.forEach((bubble, index) => {
    const wrap = document.createElement("div"); wrap.className = `child-bubble bubble-${index % 5}`;
    const input = document.createElement("input"); input.value = bubble; input.setAttribute("aria-label", `Connected idea ${index + 1}`);
    input.addEventListener("change", () => { map.bubbles[index] = input.value.trim() || "Idea"; save(); });
    const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "×"; remove.setAttribute("aria-label", "Remove bubble");
    remove.addEventListener("click", () => { map.bubbles.splice(index, 1); save(); renderBoard(); });
    wrap.append(input, remove); children.append(wrap);
  });
  el.querySelector(".add-bubble").addEventListener("click", () => { if (map.bubbles.length < 5) { map.bubbles.push("New idea"); save(); renderBoard(); } });
  el.querySelector(".delete-item").addEventListener("click", () => removeItem(map, project));
  return el;
}

function renderVenn(venn, project) {
  const el = $("#vennTemplate").content.firstElementChild.cloneNode(true); place(el, venn); el.dataset.id = venn.id;
  const inputs = el.querySelectorAll("input");
  [venn.left, venn.right, venn.overlap].forEach((value, index) => { inputs[index].value = value; inputs[index].addEventListener("change", () => { ["left", "right", "overlap"].forEach((key, keyIndex) => { if (keyIndex === index) venn[key] = inputs[index].value.trim() || inputs[index].defaultValue; }); project.updatedAt = now(); save(); }); });
  el.querySelector(".delete-item").addEventListener("click", () => removeItem(venn, project));
  return el;
}

function renderFlow(flow, project) {
  const el = $("#flowTemplate").content.firstElementChild.cloneNode(true); place(el, flow); el.dataset.id = flow.id;
  const body = el.querySelector(".flow-body");
  flow.steps.forEach((step, index) => {
    const row = document.createElement("div"); row.className = "flow-step";
    const input = document.createElement("input"); input.value = step; input.setAttribute("aria-label", `Step ${index + 1}`);
    input.addEventListener("change", () => { flow.steps[index] = input.value.trim() || `Step ${index + 1}`; project.updatedAt = now(); save(); });
    const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "×"; remove.setAttribute("aria-label", `Remove step ${index + 1}`);
    remove.addEventListener("click", () => { flow.steps.splice(index, 1); save(); renderBoard(); });
    row.append(input, remove); body.append(row);
  });
  el.querySelector(".add-step").addEventListener("click", () => { if (flow.steps.length < 6) { flow.steps.push(`Step ${flow.steps.length + 1}`); save(); renderBoard(); } });
  el.querySelector(".delete-item").addEventListener("click", () => removeItem(flow, project));
  return el;
}

function place(el, item) { el.style.left = `${item.x}px`; el.style.top = `${item.y}px`; }
function removeItem(item, project) { if (confirm(`Delete this ${item.type === "note" ? "group" : "bubble map"}?`)) { project.items = project.items.filter(entry => entry.id !== item.id); save(); renderBoard(); } }

function findOpenPosition(type, project) {
  const size = ITEM_SIZES[type];
  for (let attempt = 0; attempt < 160; attempt++) {
    const x = 70 + Math.floor(Math.random() * Math.max(200, project.width - size.w - 140));
    const y = 80 + Math.floor(Math.random() * Math.max(200, project.height - size.h - 160));
    const overlaps = project.items.some(item => { const other = ITEM_SIZES[item.type]; return x < item.x + other.w + 34 && x + size.w + 34 > item.x && y < item.y + other.h + 34 && y + size.h + 34 > item.y; });
    if (!overlaps) return { x, y };
  }
  project.width += 700; project.height += 500;
  return { x: project.width - size.w - 120, y: project.height - size.h - 120 };
}

function makeDraggable(el, item, project) {
  const handle = el.querySelector(".drag-handle");
  handle.addEventListener("pointerdown", event => {
    if (event.target.closest("button, input, select")) return;
    event.preventDefault(); handle.setPointerCapture(event.pointerId); el.classList.add("dragging");
    const startX = event.clientX, startY = event.clientY, originX = item.x, originY = item.y;
    const move = moveEvent => { item.x = Math.max(20, originX + (moveEvent.clientX - startX) / project.zoom); item.y = Math.max(20, originY + (moveEvent.clientY - startY) / project.zoom); place(el, item); expandCanvas(project, item); };
    const up = () => { handle.removeEventListener("pointermove", move); el.classList.remove("dragging"); project.updatedAt = now(); save(); };
    handle.addEventListener("pointermove", move); handle.addEventListener("pointerup", up, { once: true }); handle.addEventListener("pointercancel", up, { once: true });
  });
}

function expandCanvas(project, item) {
  const size = ITEM_SIZES[item.type]; let changed = false;
  if (item.x + size.w + 400 > project.width) { project.width += 800; changed = true; }
  if (item.y + size.h + 300 > project.height) { project.height += 600; changed = true; }
  if (changed) applyZoom(project);
}

function openDialog(dialog, input) { dialog.showModal(); requestAnimationFrame(() => input.focus()); }
function showHome() { activeId = null; searchTerm = ""; searchInput.value = ""; $("#mainAddButton").innerHTML = '<span aria-hidden="true">＋</span> New whiteboard'; renderHome(); }

$("#homeButton").addEventListener("click", showHome); $("#backButton").addEventListener("click", showHome);
[$("#mainAddButton"), $("#heroAddBoard")].forEach(button => button.addEventListener("click", () => activeId ? openDialog($("#groupDialog"), $("#groupNameInput")) : openDialog($("#whiteboardDialog"), $("#whiteboardNameInput"))));
$("#addGroupButton").addEventListener("click", () => openDialog($("#groupDialog"), $("#groupNameInput")));
$("#whiteboardForm").addEventListener("submit", event => { if (event.submitter?.value === "cancel") return; event.preventDefault(); const input = $("#whiteboardNameInput"); const name = input.value.trim(); if (name) { const project = makeProject(name); projects.unshift(project); save(); event.currentTarget.reset(); $("#whiteboardDialog").close(); openProject(project.id); } });
$("#groupForm").addEventListener("submit", event => { if (event.submitter?.value === "cancel") return; event.preventDefault(); const input = $("#groupNameInput"); const title = input.value.trim(); const project = activeProject(); if (title && project) { const pos = findOpenPosition("note", project); project.items.push({ id: id(), type: "note", title, color: selectedColor, ...pos, ideas: [] }); project.updatedAt = now(); save(); event.currentTarget.reset(); $("#groupDialog").close(); renderBoard(); canvasShell.scrollTo({ left: Math.max(0, pos.x - 80), top: Math.max(0, pos.y - 80), behavior: "smooth" }); } });
$("#visualSelect").addEventListener("change", event => {
  const type = event.target.value; if (!type) return; const project = activeProject(); const pos = findOpenPosition(type, project);
  if (type === "map") project.items.push({ id: id(), type, ...pos, center: "Main idea", bubbles: ["First thought", "Second thought"] });
  if (type === "venn") project.items.push({ id: id(), type, ...pos, left: "Idea A", right: "Idea B", overlap: "Both" });
  if (type === "flow") project.items.push({ id: id(), type, ...pos, steps: ["Start", "Next step", "Finish"] });
  project.updatedAt = now(); save(); renderBoard(); event.target.value = "";
  canvasShell.scrollTo({ left: Math.max(0, pos.x * project.zoom - 80), top: Math.max(0, pos.y * project.zoom - 80), behavior: "smooth" });
});

function setZoom(value, keepCenter = true) {
  const project = activeProject(); if (!project) return;
  const oldZoom = project.zoom; const centerX = (canvasShell.scrollLeft + canvasShell.clientWidth / 2) / oldZoom; const centerY = (canvasShell.scrollTop + canvasShell.clientHeight / 2) / oldZoom;
  project.zoom = Math.min(1.6, Math.max(.2, Math.round(value * 20) / 20)); applyZoom(project);
  if (keepCenter) { canvasShell.scrollLeft = centerX * project.zoom - canvasShell.clientWidth / 2; canvasShell.scrollTop = centerY * project.zoom - canvasShell.clientHeight / 2; }
  save();
}
$("#zoomIn").addEventListener("click", () => setZoom(activeProject().zoom + .1));
$("#zoomOut").addEventListener("click", () => setZoom(activeProject().zoom - .1));
$("#zoomReset").addEventListener("click", () => setZoom(1));
$("#zoomFit").addEventListener("click", () => { const project = activeProject(); const fit = Math.min((canvasShell.clientWidth - 40) / project.width, (canvasShell.clientHeight - 40) / project.height, 1); setZoom(fit, false); canvasShell.scrollTo({ left: 0, top: 0, behavior: "smooth" }); });
searchInput.addEventListener("input", event => { searchTerm = event.target.value; activeId ? renderBoard() : renderHome(); });
$("#projectSort").addEventListener("change", event => { projectSort = event.target.value; renderHome(); });
document.addEventListener("keydown", event => { if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); searchInput.focus(); } });

document.querySelectorAll("dialog .close-button").forEach(button => button.addEventListener("click", event => { event.preventDefault(); button.closest("dialog").close(); }));

COLORS.forEach((color, index) => { const button = document.createElement("button"); button.type = "button"; button.className = `color-choice${index === 0 ? " selected" : ""}`; button.style.background = color; button.setAttribute("aria-label", `Choose color ${index + 1}`); button.addEventListener("click", () => { selectedColor = color; $("#colorChoices").querySelectorAll("button").forEach(choice => choice.classList.remove("selected")); button.classList.add("selected"); }); $("#colorChoices").append(button); });

renderHome();
