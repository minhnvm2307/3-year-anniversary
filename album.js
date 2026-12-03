"use strict";

const byId = id => document.getElementById(id);
const samplePhotos = Array.from({ length: 3 }, (_, index) => ({
  title: "Kỷ niệm " + (index + 1),
  date: "",
  description: ""
}));
const defaults = {
  names: "",
  date: "",
  intro: "",
  letter: "",
  photos: samplePhotos.map(({ title, date, description }) => ({ title, date, description, file: null })),
  movies: []
};
const publishedAlbum = globalThis.publishedAlbum ?? null;
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const stage = byId("album-stage");
const slider = byId("memory-slider");
const timeline = byId("timeline-steps");
const timelineWindow = byId("timeline-window");
const storyFlow = byId("story-flow");
const scenes = Array.from(storyFlow.children);
const storyKey = "nhung-ngay-co-nhau:journey";
const photoDialog = byId("photo-dialog");
const editor = byId("editor");
const form = byId("album-form");
const status = byId("form-status");
const video = byId("video");
const filmFrame = byId("film-frame");
const filmSection = byId("doan-phim");
const playCircle = byId("play-circle");
const maxPhotos = 24;
const maxMemoryMedia = 8;
const maxMovies = 8;
const maxImageBytes = 12 * 1024 ** 2;
const maxMovieBytes = 70 * 1024 ** 2;
const maxAlbumBytes = 95 * 1024 ** 2;
const imageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "image/bmp"]);
const videoTypes = new Set(["video/mp4", "video/webm"]);
const mediaTypes = new Set([...imageTypes, ...videoTypes]);

let album = publishedAlbum ?? defaults;
let mediaURLs = [];
let memoryMedia = [];
let memoryOrder = [];
let storyPosition = 0;
let currentScene = scenes[0];
let currentMemory = null;
let storyReady = false;
let transitionUntil = 0;
let gesture = null;
let suppressClickUntil = 0;
let movieURLs = [];
let activeMovie = 0;
let draftPhotos = [];

function openStorage() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("album-ky-niem", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("albums");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storage(mode, value) {
  const db = await openStorage();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction("albums", mode);
      const store = transaction.objectStore("albums");
      const request = mode === "readonly" ? store.get("current") : store.put(value, "current");
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

function memoryDate(text) {
  const value = text.trim().replace(/^(?:ngày|tháng)\s+/i, "");
  const iso = /^(\d{4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?$/.exec(value);
  const vietnamese = /^(?:(\d{1,2})[-/.])?(\d{1,2})[-/.](\d{4})$/.exec(value);
  if (!iso && !vietnamese) return null;
  const year = Number(iso?.[1] ?? vietnamese[3]);
  const month = Number((iso ? iso[2] : vietnamese[2]) ?? 1);
  const day = Number((iso ? iso[3] : vietnamese[1]) ?? 1);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.getTime();
}

function orderedMemories(photos) {
  const unchangedSample = photos.length === samplePhotos.length && photos.every((photo, index) =>
    !photo.file && !photo.media?.length && photo.date === samplePhotos[index].date && photo.title === samplePhotos[index].title
  );
  if (unchangedSample) return [1, 2, 0];
  const records = photos.map((photo, index) => ({ index, date: memoryDate(photo.date) }));
  const dated = records.filter(record => record.date !== null).sort((a, b) => a.date - b.date);
  let nextDated = 0;
  return records.map(record => record.date === null ? record.index : dated[nextDated++].index);
}

function transitionPanel(outgoing, incoming, animate) {
  if (outgoing === incoming) return;
  if (incoming) {
    incoming.hidden = false;
    incoming.inert = false;
    if (animate) incoming.classList.add("is-entering");
  }
  if (!outgoing) return;
  outgoing.inert = true;
  if (!animate) {
    outgoing.hidden = true;
    return;
  }
  outgoing.classList.add("is-leaving");
  setTimeout(() => {
    outgoing.hidden = true;
    outgoing.classList.remove("is-leaving");
    incoming?.classList.remove("is-entering");
  }, 420);
}

function renderStory(position, animate = false, focus = false) {
  const lastMemory = memoryOrder.length;
  const phase = position === 0 ? 0 : position <= lastMemory ? 1 : position === lastMemory + 1 ? 2 : 3;
  const nextScene = scenes[phase];
  const nextMemory = phase === 1 ? slider.children[position - 1] : null;
  const leavingFilm = currentScene === filmSection && nextScene !== filmSection;
  if (leavingFilm) video.pause();
  currentMemory?.querySelector(".memory-loop").pause();

  transitionPanel(currentMemory, nextMemory, animate && currentScene === nextScene);
  transitionPanel(currentScene, nextScene, animate);
  storyPosition = position;
  currentScene = nextScene;
  currentMemory = nextMemory;
  if (currentMemory) {
    updateTimeline(position - 1, animate);
    playMemoryClip(currentMemory);
  }

  if (focus) {
    const heading = currentMemory?.querySelector("h3") ?? currentScene.querySelector("h1, h2");
    heading?.focus({ preventScroll: true });
  }
}

function moveStory(position) {
  const animate = !motion.matches;
  if (animate) transitionUntil = performance.now() + 430;
  renderStory(position, animate, true);
  try { sessionStorage.setItem(storyKey, String(storyPosition)); } catch {}
}

function advanceStory() {
  if (!storyReady || storyPosition >= memoryOrder.length + 2 || performance.now() < transitionUntil) return;
  moveStory(storyPosition + 1);
}

storyFlow.addEventListener("click", event => {
  if (event.target.closest("[data-story-next]")) advanceStory();
});
document.addEventListener("keydown", event => {
  if (event.key !== "ArrowRight" || event.repeat || event.target.closest("dialog, video, input, textarea")) return;
  event.preventDefault();
  advanceStory();
});
storyFlow.addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.button !== 0 || event.target.closest(".film-frame, .clip-picker, .memory-media-picker")) return;
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
});
storyFlow.addEventListener("pointercancel", () => { gesture = null; });
storyFlow.addEventListener("pointerup", event => {
  if (!gesture || gesture.id !== event.pointerId) return;
  const dx = event.clientX - gesture.x;
  const dy = event.clientY - gesture.y;
  gesture = null;
  if (dx > -50 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
  suppressClickUntil = performance.now() + 350;
  advanceStory();
});
storyFlow.addEventListener("click", event => {
  if (performance.now() >= suppressClickUntil) return;
  event.preventDefault();
  event.stopPropagation();
}, true);

function updateTimeline(position, animate) {
  timeline.style.setProperty("--timeline-progress", position / Math.max(1, memoryOrder.length - 1));
  for (const [index, marker] of Array.from(timeline.children).entries()) {
    marker.classList.toggle("is-visited", index < position);
    if (index === position) marker.setAttribute("aria-current", "step");
    else marker.removeAttribute("aria-current");
  }
  const current = timeline.children[position];
  timelineWindow.scrollTo({
    left: current.offsetLeft + (current.offsetWidth - timelineWindow.clientWidth) / 2,
    behavior: animate ? "smooth" : "instant"
  });
}

function playMemoryClip(item) {
  const clip = item.querySelector(".memory-loop");
  if (!clip.hidden) clip.play().catch(() => {});
}

function selectMemoryMedia(item, position) {
  const media = memoryMedia[Number(item.dataset.memory)][position];
  const frame = item.querySelector(".memory-frame");
  const photo = frame.querySelector(".memory-image");
  const image = photo.querySelector("img");
  const clip = frame.querySelector(".memory-loop");
  clip.pause();
  clip.muted = true;
  photo.hidden = media.isVideo || !media.src;
  clip.hidden = !media.isVideo;
  if (media.isVideo) {
    frame.style.removeProperty("--photo-backdrop");
    clip.src = media.src;
    if (item === currentMemory) playMemoryClip(item);
  } else {
    if (clip.hasAttribute("src")) {
      clip.removeAttribute("src");
      clip.load();
    }
    frame.style.setProperty("--photo-backdrop", "url(" + media.src + ")");
    if (media.src) image.src = media.src;
    else image.removeAttribute("src");
  }
  for (const [index, option] of Array.from(item.querySelector(".memory-media-picker").children).entries()) {
    option.setAttribute("aria-pressed", String(index === position));
  }
}

function renderMemories() {
  memoryOrder = orderedMemories(album.photos);
  slider.replaceChildren();
  timeline.replaceChildren();
  timeline.style.setProperty("--timeline-count", memoryOrder.length);
  updateTimelineStyle();
  memoryOrder.forEach((index, position) => {
    const photo = album.photos[index];
    const item = byId("memory-template").content.firstElementChild.cloneNode(true);
    item.id = "memory-" + position;
    item.dataset.memory = index;
    item.setAttribute("aria-label", "Kỷ niệm " + (position + 1) + " / " + memoryOrder.length);
    const frame = item.querySelector(".memory-image");
    frame.setAttribute("aria-label", "Mở ảnh " + photo.title);
    frame.querySelector("img").draggable = false;
    item.querySelector("video").addEventListener("contextmenu", event => event.preventDefault());
    item.querySelector(".memory-date").textContent = photo.date;
    item.querySelector(".memory-count").textContent = "Kỷ niệm " + (position + 1) + " / " + memoryOrder.length;
    item.querySelector("h3").textContent = photo.title;
    item.querySelector(".memory-description").textContent = photo.description;
    if (position === memoryOrder.length - 1) item.querySelector("[data-story-next]").textContent = "Đến đoạn phim";
    const picker = item.querySelector(".memory-media-picker");
    const entries = memoryMedia[index];
    if (entries.length > 1) {
      picker.hidden = false;
      let images = 0;
      let clips = 0;
      for (const [mediaPosition, media] of entries.entries()) {
        const option = document.createElement("button");
        option.type = "button";
        option.className = "media-thumb";
        option.setAttribute("aria-label", media.isVideo ? "Clip " + ++clips : "Ảnh " + ++images);
        if (media.isVideo) {
          option.classList.add("media-thumb-video");
          const icon = document.createElement("span");
          icon.setAttribute("aria-hidden", "true");
          option.append(icon);
        } else {
          const thumb = document.createElement("img");
          thumb.src = media.src;
          thumb.alt = "";
          thumb.loading = "lazy";
          option.append(thumb);
        }
        option.addEventListener("click", () => selectMemoryMedia(item, mediaPosition));
        picker.append(option);
      }
    }
    selectMemoryMedia(item, 0);
    slider.append(item);

    const marker = document.createElement("li");
    const date = document.createElement("span");
    date.textContent = photo.date.replace(/^(?:ngày|tháng)\s+(?=\d)/i, "") || photo.title;
    marker.title = photo.date || photo.title;
    marker.append(date);
    timeline.append(marker);
  });
  currentMemory = null;
}

function updateTimelineStyle() {
  timeline.style.setProperty("--timeline-progress", 0);
  timelineWindow.scrollLeft = 0;
}

function renderAlbum() {
  for (const url of mediaURLs) URL.revokeObjectURL(url);
  mediaURLs = [];
  memoryMedia = album.photos.map(photo => {
    const files = [photo.file, ...(photo.media ?? [])].filter(Boolean);
    if (!files.length) return [{ src: "", isVideo: false }];
    return files.map(file => {
      const src = mediaSource(file);
      return { src, isVideo: videoTypes.has(file.type) };
    });
  });
  movieURLs = album.movies.map(clip => mediaSource(clip.file));

  byId("dedication").lastChild.textContent = album.names ? " " + album.names : " Dành cho hai đứa mình";
  byId("intro").textContent = album.intro || defaults.intro;
  const letter = album.letter || defaults.letter;
  const salutation = /^(Gửi [^\r\n]+)\r?\n[ \t]*\r?\n/i.exec(letter);
  byId("letter-dialog-title").textContent = salutation?.[1] ?? "Lá thư";
  byId("letter-content").textContent = salutation ? letter.slice(salutation[0].length) : letter;
  byId("letter-signature").hidden = Boolean(salutation);
  const anniversary = byId("anniversary");
  anniversary.hidden = !album.date;
  if (album.date) anniversary.textContent = "Bên nhau từ " + new Intl.DateTimeFormat("vi-VN", { dateStyle: "long", timeZone: "UTC" }).format(new Date(album.date + "T00:00:00Z"));

  for (const cover of stage.querySelectorAll(".polaroid")) {
    const index = Number(cover.dataset.photo);
    const coverURL = memoryMedia[index].find(media => !media.isVideo && media.src)?.src;
    if (coverURL) cover.querySelector("img").src = coverURL;
    else cover.querySelector("img").removeAttribute("src");
    cover.querySelector("img").draggable = false;
    cover.querySelector(".cover-caption").textContent = album.photos[index].title;
  }
  renderMemories();

  const picker = byId("clip-picker");
  picker.hidden = album.movies.length < 2;
  picker.replaceChildren();
  if (!picker.hidden) album.movies.forEach((clip, index) => {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "clip-option";
    option.textContent = clip.title;
    option.addEventListener("click", () => {
      if (index !== activeMovie) selectMovie(index);
      playMovie();
    });
    picker.append(option);
  });
  selectMovie(0);
  const footerText = byId("album-media-status");
  const realPhotos = album.photos.filter(photo => photo.file || photo.media?.some(file => imageTypes.has(file.type))).length;
  if (album.movies.length && realPhotos === album.photos.length) {
    footerText.textContent = "Album của hai đứa";
  } else if (!album.movies.length && realPhotos === 0) {
    footerText.textContent = "Ảnh và phim minh họa";
  } else if (!album.movies.length && realPhotos === album.photos.length) {
    footerText.textContent = "Đoạn phim minh họa";
  } else {
    footerText.textContent = album.movies.length ? "Có ảnh minh họa" : "Có ảnh và phim minh họa";
  }
}

function mediaSource(file) {
  if (!(file instanceof Blob)) return file.src;
  const url = URL.createObjectURL(file);
  mediaURLs.push(url);
  return url;
}

slider.addEventListener("click", event => {
  const trigger = event.target.closest(".memory-image");
  if (!trigger || trigger.closest("article") !== currentMemory) return;
  const index = Number(currentMemory.dataset.memory);
  const photo = album.photos[index];
  byId("photo-large").src = trigger.querySelector("img").src;
  byId("photo-large").alt = photo.title;
  byId("photo-caption").textContent = photo.title;
  photoDialog.showModal();
});

stage.addEventListener("pointermove", event => {
  if (motion.matches || event.pointerType !== "mouse") return;
  const rect = stage.getBoundingClientRect();
  stage.style.setProperty("--mx", ((event.clientX - rect.left) / rect.width - .5) * 21 + "deg");
  stage.style.setProperty("--my", ((event.clientY - rect.top) / rect.height - .5) * -17 + "deg");
});
stage.addEventListener("pointerleave", () => {
  stage.style.setProperty("--mx", "0deg");
  stage.style.setProperty("--my", "0deg");
});

function fitMovie(width, height) {
  if (!width || !height) return;
  const ratio = width / height;
  filmFrame.style.setProperty("--clip-ratio", ratio);
  filmSection.dataset.orientation = ratio < 1.15 ? "tall" : "wide";
}

for (const event of ["loadedmetadata", "resize"]) {
  video.addEventListener(event, () => fitMovie(video.videoWidth, video.videoHeight));
}

function selectMovie(index) {
  video.pause();
  activeMovie = index;
  video.controls = false;
  if (album.movies.length) {
    video.removeAttribute("poster");
    video.preload = "auto";
  } else {
    video.preload = "metadata";
    fitMovie(16, 9);
  }
  const source = movieURLs[index];
  if (source) video.src = source;
  else video.removeAttribute("src");
  video.load();
  playCircle.hidden = !source;
  playCircle.setAttribute("aria-label", "Phát đoạn phim");
  for (const [position, option] of Array.from(byId("clip-picker").children).entries()) {
    option.setAttribute("aria-pressed", String(position === index));
  }
}

async function playMovie() {
  const source = video.src;
  video.controls = true;
  playCircle.hidden = true;
  try {
    await video.play();
  } catch {
    if (video.src !== source) return;
    video.controls = false;
    playCircle.hidden = false;
    playCircle.setAttribute("aria-label", "Thử phát lại đoạn phim");
  }
}
playCircle.addEventListener("click", playMovie);

const letterDialog = byId("letter-dialog");
const envelope = byId("envelope-scene");
let letterTimer;
byId("open-letter").addEventListener("click", () => {
  if (envelope.classList.contains("is-open")) return;
  envelope.classList.add("is-open");
  letterTimer = setTimeout(() => letterDialog.showModal(), motion.matches ? 0 : 590);
});
letterDialog.addEventListener("close", () => envelope.classList.remove("is-open"));

function replayStory() {
  if (storyPosition !== memoryOrder.length + 2 || performance.now() < transitionUntil) return;
  clearTimeout(letterTimer);
  if (letterDialog.open) letterDialog.close();
  envelope.classList.remove("is-open");
  selectMovie(0);
  for (const memory of slider.children) selectMemoryMedia(memory, 0);
  updateTimelineStyle();
  for (const scene of scenes) scene.scrollTop = 0;
  moveStory(0);
}

for (const button of document.querySelectorAll("[data-story-replay]")) {
  button.addEventListener("click", replayStory);
}

for (const dialog of document.querySelectorAll("dialog")) {
  dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
}

function field(label, type, value = "", limit) {
  const wrapper = document.createElement("label");
  wrapper.append(label);
  const input = document.createElement("input");
  input.type = type;
  if (type !== "file") input.value = value;
  if (limit) input.maxLength = limit;
  wrapper.append(input);
  return [wrapper, input];
}

function addPhotoFields(photo, index) {
  const details = document.createElement("details");
  details.className = "image-editor";
  const summary = document.createElement("summary");
  summary.textContent = photo.title || "Mốc kỷ niệm mới";
  const [captionField, caption] = field("Tên kỷ niệm", "text", photo.title, 80);
  const [dateField, date] = field("Mốc thời gian", "text", photo.date, 60);
  date.placeholder = "Ví dụ: 14/02/2025";
  const [descriptionField, description] = field("Chú thích", "text", photo.description, 220);
  const [uploadField, upload] = field(photo.file ? "Đổi ảnh chính đã lưu" : "Chọn ảnh chính (tùy chọn)", "file");
  upload.accept = Array.from(imageTypes).join(",");
  const [mediaField, mediaInput] = field("Thêm ảnh hoặc video lặp", "file");
  mediaInput.accept = Array.from(mediaTypes).join(",");
  mediaInput.multiple = true;
  const mediaList = document.createElement("ul");
  mediaList.className = "draft-media";
  caption.addEventListener("input", () => { summary.textContent = caption.value || "Mốc kỷ niệm mới"; });
  const row = document.createElement("div");
  row.className = "form-pair";
  row.append(captionField, dateField);
  details.append(summary, row, descriptionField, uploadField, mediaField, mediaList);
  const draft = { photo, caption, date, description, upload, media: [...(photo.media ?? [])] };
  function renderMediaList() {
    mediaList.replaceChildren();
    draft.media.forEach((file, position) => {
      const item = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = file.name || (videoTypes.has(file.type) ? "Clip " : "Ảnh ") + (position + 1);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "text-action";
      remove.textContent = "Bỏ";
      remove.setAttribute("aria-label", "Bỏ " + name.textContent);
      remove.addEventListener("click", () => {
        draft.media.splice(position, 1);
        renderMediaList();
        mediaInput.focus();
      });
      item.append(name, remove);
      mediaList.append(item);
    });
  }
  mediaInput.addEventListener("change", () => {
    const added = Array.from(mediaInput.files);
    mediaInput.value = "";
    try {
      for (const file of added) validateMemoryMedia(file);
      checkMemoryCount(draft.media.length + added.length + Number(Boolean(upload.files[0] || photo.file)));
      draft.media.push(...added);
      renderMediaList();
      status.textContent = "";
    } catch (error) {
      status.textContent = error.message;
    }
  });
  renderMediaList();
  if (index >= samplePhotos.length) {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "text-action";
    remove.textContent = "Bỏ mốc này";
    remove.addEventListener("click", () => {
      draftPhotos = draftPhotos.filter(entry => entry !== draft);
      details.remove();
      byId("add-photo").disabled = false;
    });
    details.append(remove);
  }
  draftPhotos.push(draft);
  byId("image-fields").append(details);
  return details;
}

function fillEditor() {
  for (const key of ["names", "date", "intro", "letter"]) form.elements[key].value = album[key];
  form.elements.movie.value = "";
  byId("editing-film").textContent = album.movies.length ? "Đang dùng " + album.movies.length + " video đã lưu. Chọn tệp mới để thay danh sách." : "Đang dùng phim mẫu từ ảnh minh họa. Có thể chọn tối đa 8 video.";
  byId("image-fields").replaceChildren();
  draftPhotos = [];
  album.photos.forEach(addPhotoFields);
  byId("add-photo").disabled = draftPhotos.length >= maxPhotos;
}

byId("open-editor").addEventListener("click", () => {
  status.textContent = "";
  fillEditor();
  editor.showModal();
});
byId("add-photo").addEventListener("click", () => {
  if (draftPhotos.length >= maxPhotos) return;
  const details = addPhotoFields({ title: "", date: "", description: "", file: null }, draftPhotos.length);
  details.open = true;
  details.querySelector("input").focus();
  byId("add-photo").disabled = draftPhotos.length >= maxPhotos;
});

function validateMedia(file, types, limit, label) {
  if (!file) return;
  if (!types.has(file.type) || !file.size) throw new Error("Định dạng tệp " + label + " chưa được hỗ trợ.");
  if (file.size > limit) throw new Error("Tệp " + label + " vượt quá " + limit / 1024 ** 2 + " MB.");
}

function validateAlbumSize(value) {
  const movieBytes = value.movies.reduce((total, clip) => total + clip.file.size, 0);
  const memoryBytes = value.photos.reduce((total, photo) => {
    return total + (photo.file?.size || 0) + photo.media.reduce((sum, file) => sum + file.size, 0);
  }, 0);
  const size = movieBytes + memoryBytes;
  if (size > maxAlbumBytes) throw new Error("Tổng dung lượng album vượt quá 95 MB.");
}

function validateMemoryMedia(file) {
  const isVideo = videoTypes.has(file.type);
  validateMedia(file, isVideo ? videoTypes : imageTypes, isVideo ? maxMovieBytes : maxImageBytes, isVideo ? "video" : "ảnh");
}

function checkMemoryCount(count) {
  if (count > maxMemoryMedia) throw new Error("Mỗi mốc có thể dùng tối đa " + maxMemoryMedia + " ảnh và video.");
}

function editorValues() {
  const photos = draftPhotos.map((draft, index) => {
    const file = draft.upload.files[0] ?? draft.photo.file;
    const media = [...draft.media];
    if (!file && !media.length && index >= samplePhotos.length) throw new Error("Thêm ít nhất một ảnh hoặc video cho mốc mới.");
    validateMedia(file, imageTypes, maxImageBytes, "ảnh");
    for (const entry of media) validateMemoryMedia(entry);
    checkMemoryCount(media.length + Number(Boolean(file)));
    return {
      title: draft.caption.value.trim() || samplePhotos[index]?.title || "Kỷ niệm",
      date: draft.date.value.trim(),
      description: draft.description.value.trim(),
      file,
      media
    };
  });
  const uploads = Array.from(form.elements.movie.files);
  if (uploads.length > maxMovies) throw new Error("Chọn tối đa " + maxMovies + " video.");
  const movies = uploads.length ? uploads.map((file, index) => {
    validateMedia(file, videoTypes, maxMovieBytes, "video");
    return { file, title: file.name.replace(/\.[^.]+$/, "").slice(0, 80) || "Video " + (index + 1) };
  }) : album.movies;
  const value = { photos, movies, coverUpdated: true };
  for (const key of ["names", "date", "intro", "letter"]) value[key] = form.elements[key].value.trim();
  validateAlbumSize(value);
  return value;
}

function setEditorBusy(busy) {
  form.querySelector("[type=submit]").disabled = busy;
  byId("export-album").disabled = busy;
  byId("import-album").disabled = busy;
}

async function applyAlbum(value) {
  if (publishedAlbum) value.publishedRevision = publishedAlbum.publishedRevision;
  try {
    await storage("readwrite", value);
  } catch {
    throw new Error("Trình duyệt chưa lưu được album. Kiểm tra dung lượng trống hoặc thử dùng trình duyệt khác.");
  }
  album = value;
  renderAlbum();
  fillEditor();
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  setEditorBusy(true);
  try {
    await applyAlbum(editorValues());
    editor.close();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    setEditorBusy(false);
  }
});

async function encode(file) {
  if (!file) return null;
  if (!(file instanceof Blob)) {
    const response = await fetch(file.src);
    if (!response.ok) throw new Error("Không thể tải tệp của album đã xuất bản.");
    file = await response.blob();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

byId("export-album").addEventListener("click", async () => {
  setEditorBusy(true);
  status.textContent = "Đang chuẩn bị tệp album…";
  try {
    const value = editorValues();
    const photos = await Promise.all(value.photos.map(async photo => ({
      ...photo,
      file: await encode(photo.file),
      media: await Promise.all(photo.media.map(encode))
    })));
    const movies = await Promise.all(value.movies.map(async clip => ({ ...clip, file: await encode(clip.file) })));
    const payload = { version: 3, ...value, photos, movies };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "nhung-ngay-co-nhau.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    status.textContent = "Đã chuẩn bị tệp album để tải xuống.";
  } catch (error) {
    status.textContent = error.message;
  } finally {
    setEditorBusy(false);
  }
});

function decode(data, types, maxBytes, label) {
  if (data === null) return null;
  const match = typeof data === "string" && /^data:([a-z0-9/-]+);base64,([a-z0-9+/=]+)$/i.exec(data);
  if (!match || !types.has(match[1])) throw new Error("Tệp album chứa định dạng " + label + " chưa được hỗ trợ.");
  if (match[2].length > 4 * Math.ceil(maxBytes / 3)) throw new Error("Tệp " + label + " quá lớn.");
  const bytes = Uint8Array.from(atob(match[2]), char => char.charCodeAt(0));
  const file = new Blob([bytes], { type: match[1] });
  validateMedia(file, types, maxBytes, label);
  return file;
}

function importValues(payload) {
  if (![1, 2, 3].includes(payload?.version) || !Array.isArray(payload.photos) || payload.photos.length < 3 || payload.photos.length > maxPhotos) throw new Error("Tệp album không đúng định dạng.");
  const safeText = (text, limit) => typeof text === "string" ? text.slice(0, limit) : "";
  const date = safeText(payload.date, 10);
  const clips = payload.version === 1 ? (payload.movie ? [{ title: "Video 1", file: payload.movie }] : []) : payload.movies;
  if (!Array.isArray(clips) || clips.length > maxMovies) throw new Error("Tệp album chứa danh sách video không hợp lệ.");
  const movies = clips.map((clip, index) => {
    const file = decode(clip.file, videoTypes, maxMovieBytes, "video");
    if (!file) throw new Error("Tệp album thiếu video.");
    return { file, title: safeText(clip.title, 80) || "Video " + (index + 1) };
  });
  const value = {
    names: safeText(payload.names, 70),
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) ? date : "",
    intro: payload.version === 3 ? safeText(payload.intro, 280) : defaults.intro,
    coverUpdated: true,
    letter: safeText(payload.letter, 4000),
    movies,
    photos: payload.photos.map((photo, index) => {
      const file = decode(photo.file, imageTypes, maxImageBytes, "ảnh");
      const entries = payload.version === 3 ? photo.media : [];
      if (!Array.isArray(entries)) throw new Error("Tệp album chứa danh sách ảnh hoặc video không hợp lệ.");
      checkMemoryCount(entries.length + Number(Boolean(file)));
      const media = entries.map(entry => {
        const isVideo = typeof entry === "string" && entry.startsWith("data:video/");
        const decoded = decode(entry, mediaTypes, isVideo ? maxMovieBytes : maxImageBytes, isVideo ? "video" : "ảnh");
        if (!decoded) throw new Error("Tệp album thiếu ảnh hoặc video.");
        validateMemoryMedia(decoded);
        return decoded;
      });
      if (!file && !media.length && index >= samplePhotos.length) throw new Error("Tệp album thiếu ảnh hoặc video của một mốc.");
      return {
        title: safeText(photo.title, 80) || samplePhotos[index]?.title || "Kỷ niệm",
        date: safeText(photo.date, 60),
        description: safeText(photo.description, 220),
        file,
        media
      };
    })
  };
  validateAlbumSize(value);
  return value;
}

byId("import-album").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  if (!window.confirm("Thay album đang lưu trong trình duyệt bằng tệp đã chọn?")) return;
  setEditorBusy(true);
  status.textContent = "Đang nhập album…";
  try {
    if (file.size > 128 * 1024 ** 2) throw new Error("Tệp album quá lớn.");
    const value = importValues(JSON.parse(await file.text()));
    await applyAlbum(value);
    status.textContent = "Đã nhập và lưu album trên trình duyệt này.";
  } catch (error) {
    status.textContent = error instanceof SyntaxError ? "Tệp album không đúng định dạng." : error.message;
  } finally {
    setEditorBusy(false);
  }
});

renderAlbum();
storage("readonly").then(saved => {
  if (!saved || (publishedAlbum && saved.publishedRevision !== publishedAlbum.publishedRevision)) return;
  album = {
    ...saved,
    intro: saved.coverUpdated ? saved.intro : defaults.intro,
    movies: saved.movies ?? (saved.movie ? [{ title: "Video 1", file: saved.movie }] : [])
  };
  renderAlbum();
  if (editor.open) fillEditor();
}).catch(() => {}).finally(() => {
  let savedPosition = 0;
  try { savedPosition = Number(sessionStorage.getItem(storyKey)); } catch {}
  if (Number.isInteger(savedPosition) && savedPosition > 0 && savedPosition <= memoryOrder.length + 2) {
    renderStory(savedPosition);
  }
  storyReady = true;
  byId("open-story").disabled = false;
});
