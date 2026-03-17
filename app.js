const galleryData = window.GALLERY_DATA;

const root = document.getElementById("gallery-root");
const lightbox = document.getElementById("lightbox");
const lightboxClose = document.getElementById("lightbox-close");
const mediaViewer = document.getElementById("media-viewer");
const bookViewer = document.getElementById("book-viewer");
const lightboxImage = document.getElementById("lightbox-image");
const lightboxTitle = document.getElementById("lightbox-title");
const lightboxMeta = document.getElementById("lightbox-meta");
const lightboxCounter = document.getElementById("lightbox-counter");
const lightboxPrev = document.getElementById("lightbox-prev");
const lightboxNext = document.getElementById("lightbox-next");
const bookTitle = document.getElementById("book-title");
const bookMeta = document.getElementById("book-meta");
const bookPrev = document.getElementById("book-prev");
const bookNext = document.getElementById("book-next");
const bookPageLeft = document.getElementById("book-page-left");
const bookPageRight = document.getElementById("book-page-right");
const bookMeasure = document.getElementById("book-measure");
const petalCanvas = document.getElementById("petal-layer");
const bookPaginationCache = new Map();

const viewerState = {
  mode: null,
  item: null,
  imageIndex: 0,
  pages: [],
  spreadIndex: 0,
};

document.title = galleryData?.title || "Gallery";

renderGallery();
setupLightbox();
setupPetals();

function renderGallery() {
  if (!galleryData?.sections?.length) {
    root.innerHTML = "<p class='gallery-empty'>No gallery content found.</p>";
    return;
  }

  root.innerHTML = "";

  galleryData.sections.forEach((section) => {
    const sectionElement = document.createElement("section");
    sectionElement.className = "gallery-section";

    const countLabel = `${section.items.length} ${section.items.length === 1 ? "collection" : "collections"}`;
    sectionElement.innerHTML = `
      <div class="gallery-section__header">
        <div>
          <h2 class="gallery-section__title">${escapeHtml(section.title)}</h2>
        </div>
        <p class="gallery-section__count">${countLabel}</p>
      </div>
    `;

    if (!section.items.length) {
      const empty = document.createElement("p");
      empty.className = "gallery-empty";
      empty.textContent = "No content yet.";
      sectionElement.appendChild(empty);
      root.appendChild(sectionElement);
      return;
    }

    const grid = document.createElement("div");
    grid.className = "gallery-grid";

    section.items.forEach((item) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "gallery-card";
      card.setAttribute("aria-label", createCardLabel(item, section.title));
      card.innerHTML = item.type === "novel" ? renderNovelCard(item) : renderArtCard(item, section.title);
      card.addEventListener("click", () => {
        if (item.type === "novel") {
          openBook(item);
        } else {
          openArt(item, 0);
        }
      });
      grid.appendChild(card);
    });

    sectionElement.appendChild(grid);
    root.appendChild(sectionElement);
  });
}

function renderArtCard(item, sectionTitle) {
  return `
    <div class="gallery-card__frame">
      <img src="${encodeURI(item.coverImage)}" alt="${escapeHtml(item.folderName)} preview" loading="lazy" />
      <div class="gallery-card__badges">
        ${item.draft ? '<span class="gallery-badge gallery-badge--draft">Draft</span>' : ""}
      </div>
      ${
        item.imageCount > 1
          ? `<span class="gallery-badge gallery-badge--count">${item.imageCount} images</span>`
          : ""
      }
    </div>
    <div class="gallery-card__info">
      <p class="gallery-card__title">${escapeHtml(item.folderName)}</p>
    </div>
  `;
}

function renderNovelCard(item) {
  const coverMarkup = item.coverImage
    ? `<img src="${encodeURI(item.coverImage)}" alt="${escapeHtml(item.title)} cover" loading="lazy" />`
    : `<div class="gallery-card__placeholder">Novel</div>`;

  return `
    <div class="gallery-card__frame">
      ${coverMarkup}
      ${
        item.chapterCount > 0
          ? `<span class="gallery-badge gallery-badge--count">${item.chapterCount} ${
              item.chapterCount === 1 ? "chapter" : "chapters"
            }</span>`
          : ""
      }
    </div>
    <div class="gallery-card__info">
      <p class="gallery-card__title">${escapeHtml(item.folderName)}</p>
    </div>
  `;
}

function createCardLabel(item, sectionTitle) {
  if (item.type === "novel") {
    return `Open novel ${item.folderName} in ${sectionTitle}`;
  }
  return `Open ${item.folderName} in ${sectionTitle}`;
}

function setupLightbox() {
  lightboxPrev.addEventListener("click", () => stepImage(-1));
  lightboxNext.addEventListener("click", () => stepImage(1));
  bookPrev.addEventListener("click", () => stepSpread(-1));
  bookNext.addEventListener("click", () => stepSpread(1));
  lightboxClose.addEventListener("click", closeLightbox);

  lightbox.addEventListener("click", (event) => {
    if (!event.target.closest(".lightbox__panel")) {
      closeLightbox();
    }
  });

  lightbox.addEventListener("close", () => {
    viewerState.mode = null;
    viewerState.item = null;
    viewerState.pages = [];
    viewerState.spreadIndex = 0;
  });

  document.addEventListener("keydown", (event) => {
    if (!lightbox.open) {
      return;
    }

    if (event.key === "Escape") {
      closeLightbox();
      return;
    }

    if (viewerState.mode === "art") {
      if (event.key === "ArrowLeft") {
        stepImage(-1);
      } else if (event.key === "ArrowRight") {
        stepImage(1);
      }
    } else if (viewerState.mode === "novel") {
      if (event.key === "ArrowLeft") {
        stepSpread(-1);
      } else if (event.key === "ArrowRight") {
        stepSpread(1);
      }
    }
  });

  window.addEventListener("resize", debounce(() => {
    if (lightbox.open && viewerState.mode === "novel" && viewerState.item) {
      paginateBook(viewerState.item, false);
    }
  }, 140));
}

function openArt(item, index) {
  viewerState.mode = "art";
  viewerState.item = item;
  viewerState.imageIndex = index;
  setViewerMode("art");
  updateArtViewer();
  if (!lightbox.open) {
    lightbox.showModal();
  }
}

function openBook(item) {
  viewerState.mode = "novel";
  viewerState.item = item;
  viewerState.spreadIndex = 0;
  setViewerMode("novel");
  bookTitle.textContent = item.title;
  bookMeta.textContent = `${item.chapterCount} ${item.chapterCount === 1 ? "chapter" : "chapters"}`;

  if (!lightbox.open) {
    lightbox.showModal();
  }

  window.requestAnimationFrame(() => paginateBook(item, true));
}

function setViewerMode(mode) {
  mediaViewer.hidden = mode !== "art";
  bookViewer.hidden = mode !== "novel";
}

function closeLightbox() {
  if (lightbox.open) {
    lightbox.close();
  }
}

function stepImage(direction) {
  if (!viewerState.item || viewerState.item.imageCount <= 1) {
    return;
  }

  const imageTotal = viewerState.item.images.length;
  viewerState.imageIndex = (viewerState.imageIndex + direction + imageTotal) % imageTotal;
  updateArtViewer();
}

function updateArtViewer() {
  const item = viewerState.item;
  if (!item) {
    return;
  }

  lightboxImage.src = encodeURI(item.images[viewerState.imageIndex]);
  lightboxImage.alt = `${item.folderName} image ${viewerState.imageIndex + 1}`;
  lightboxTitle.textContent = item.folderName;
  lightboxMeta.textContent = "";
  lightboxMeta.hidden = true;
  lightboxCounter.textContent =
    item.imageCount > 1 ? `${viewerState.imageIndex + 1} / ${item.imageCount}` : "Single image";
  lightboxPrev.hidden = item.imageCount <= 1;
  lightboxNext.hidden = item.imageCount <= 1;
}

function paginateBook(item, resetSpread) {
  const pageWidth = bookPageLeft.clientWidth;
  const pageHeight = bookPageLeft.clientHeight;
  if (!pageWidth || !pageHeight) {
    window.requestAnimationFrame(() => paginateBook(item, resetSpread));
    return;
  }

  const cacheKey = `${item.id}:${pageWidth}x${pageHeight}`;
  const cachedPages = bookPaginationCache.get(cacheKey);
  if (cachedPages) {
    viewerState.pages = cachedPages;
  } else {
    const pages = buildBookPages(item.blocks, pageWidth, pageHeight);
    bookPaginationCache.set(cacheKey, pages);
    viewerState.pages = pages;
  }

  const maxSpreadIndex = Math.max(0, getSpreadCount() - 1);
  viewerState.spreadIndex = resetSpread ? 0 : Math.min(viewerState.spreadIndex, maxSpreadIndex);
  renderBookSpread();
}

function buildBookPages(blocks, pageWidth, pageHeight) {
  const measurePage = ensureMeasurePage(pageWidth, pageHeight);
  const pages = [];
  let pageBlocks = [];
  let chapterIndex = 0;

  const commitPage = () => {
    if (pageBlocks.length) {
      pages.push({ number: pages.length + 1, blocks: pageBlocks });
      pageBlocks = [];
    }
  };

  blocks.forEach((block) => {
    if (block.type === "chapter") {
      chapterIndex += 1;
      if (chapterIndex > 1 && pageBlocks.length) {
        commitPage();
      }

      if (!tryAppendBlock(pageBlocks, block, measurePage)) {
        commitPage();
        pageBlocks.push(block);
      }
      return;
    }

    appendParagraphBlock(block.text);
  });

  commitPage();

  if (!pages.length) {
    pages.push({
      number: 1,
      blocks: [{ type: "paragraph", text: "No readable content found in this document.", continuation: false }],
    });
  }

  return pages;

  function appendParagraphBlock(text) {
    let remaining = text.trim();
    let continuation = false;

    while (remaining) {
      const fittingLength = findFittingLength(remaining, pageBlocks, continuation, measurePage);
      if (fittingLength <= 0) {
        if (pageBlocks.length) {
          commitPage();
          continue;
        }
      }

      const rawLength = fittingLength > 0 ? fittingLength : Math.min(remaining.length, 140);
      const splitLength = adjustSplitLength(remaining, rawLength);
      const chunk = remaining.slice(0, splitLength).trim();
      pageBlocks.push({
        type: "paragraph",
        text: chunk,
        continuation,
      });

      remaining = remaining.slice(splitLength).trimStart();
      continuation = true;

      if (remaining) {
        commitPage();
      }
    }
  }
}

function ensureMeasurePage(pageWidth, pageHeight) {
  let measurePage = bookMeasure.querySelector(".book-page");
  if (!measurePage) {
    measurePage = document.createElement("article");
    measurePage.className = "book-page book-page--measure";
    bookMeasure.appendChild(measurePage);
  }

  measurePage.style.width = `${pageWidth}px`;
  measurePage.style.height = `${pageHeight}px`;
  return measurePage;
}

function tryAppendBlock(pageBlocks, block, measurePage) {
  const nextBlocks = [...pageBlocks, block];
  if (fitsPage(nextBlocks, measurePage)) {
    pageBlocks.push(block);
    return true;
  }
  return false;
}

function fitsPage(blocks, measurePage) {
  measurePage.innerHTML = renderPageContent(blocks, 0, true);
  return measurePage.scrollHeight <= measurePage.clientHeight + 1;
}

function findFittingLength(text, pageBlocks, continuation, measurePage) {
  let low = 1;
  let high = text.length;
  let best = 0;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const candidateBlock = {
      type: "paragraph",
      text: text.slice(0, mid).trimEnd(),
      continuation,
    };

    if (fitsPage([...pageBlocks, candidateBlock], measurePage)) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return best;
}

function adjustSplitLength(text, length) {
  if (length >= text.length) {
    return text.length;
  }

  const searchStart = Math.max(0, length - 28);
  const chunk = text.slice(searchStart, length);
  let bestBreak = -1;

  for (let index = chunk.length - 1; index >= 0; index -= 1) {
    if ("，。！？；：、,.!?;:）)”」』 ".includes(chunk[index])) {
      bestBreak = searchStart + index + 1;
      break;
    }
  }

  if (bestBreak > searchStart + 12) {
    return bestBreak;
  }

  return length;
}

function renderBookSpread() {
  const pagesPerSpread = getPagesPerSpread();
  const spreadCount = getSpreadCount();
  const startIndex = viewerState.spreadIndex * pagesPerSpread;
  const leftPage = viewerState.pages[startIndex];
  const rightPage = pagesPerSpread === 2 ? viewerState.pages[startIndex + 1] : null;

  bookPageLeft.innerHTML = leftPage ? renderPageContent(leftPage.blocks, leftPage.number, false) : renderEmptyPage();
  bookPageRight.hidden = pagesPerSpread === 1;
  if (pagesPerSpread === 2) {
    bookPageRight.innerHTML = rightPage
      ? renderPageContent(rightPage.blocks, rightPage.number, false)
      : renderEmptyPage();
  }

  bookPrev.hidden = viewerState.spreadIndex <= 0;
  bookNext.hidden = viewerState.spreadIndex >= spreadCount - 1;
}

function renderPageContent(blocks, pageNumber, forMeasure) {
  return `
    <div class="book-page__body">
      ${blocks.map(renderBlock).join("")}
    </div>
    ${forMeasure ? "" : `<div class="book-page__number">${pageNumber}</div>`}
  `;
}

function renderBlock(block) {
  if (block.type === "chapter") {
    return `<h3 class="book-block book-block--chapter">${escapeHtml(block.text)}</h3>`;
  }

  const continuationClass = block.continuation ? " is-continued" : "";
  return `<p class="book-block book-block--paragraph${continuationClass}">${escapeHtml(block.text)}</p>`;
}

function renderEmptyPage() {
  return `
    <div class="book-page__empty">
      <p>End of book</p>
    </div>
  `;
}

function getPagesPerSpread() {
  return window.matchMedia("(max-width: 900px)").matches ? 1 : 2;
}

function getSpreadCount() {
  return Math.max(1, Math.ceil(viewerState.pages.length / getPagesPerSpread()));
}

function stepSpread(direction) {
  const nextIndex = viewerState.spreadIndex + direction;
  if (nextIndex < 0 || nextIndex >= getSpreadCount()) {
    return;
  }
  viewerState.spreadIndex = nextIndex;
  renderBookSpread();
}

function debounce(callback, delay) {
  let timerId = 0;
  return (...args) => {
    window.clearTimeout(timerId);
    timerId = window.setTimeout(() => callback(...args), delay);
  };
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function setupPetals() {
  const context = petalCanvas.getContext("2d");
  if (!context) {
    return;
  }

  const petals = [];
  const petalCount = window.innerWidth < 720 ? 18 : 30;
  let width = 0;
  let height = 0;
  let animationFrame = 0;

  const resize = () => {
    width = window.innerWidth;
    height = window.innerHeight;
    petalCanvas.width = Math.floor(width * window.devicePixelRatio);
    petalCanvas.height = Math.floor(height * window.devicePixelRatio);
    petalCanvas.style.width = `${width}px`;
    petalCanvas.style.height = `${height}px`;
    context.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);
  };

  const spawnPetal = (fresh = false) => ({
    x: Math.random() * width,
    y: fresh ? Math.random() * height : -20 - Math.random() * height * 0.2,
    size: 8 + Math.random() * 10,
    speedY: 0.45 + Math.random() * 0.9,
    speedX: -0.25 + Math.random() * 0.5,
    sway: Math.random() * Math.PI * 2,
    swaySpeed: 0.008 + Math.random() * 0.02,
    rotation: Math.random() * Math.PI * 2,
    rotationSpeed: -0.01 + Math.random() * 0.02,
    alpha: 0.45 + Math.random() * 0.3,
  });

  const drawPetal = (petal) => {
    context.save();
    context.translate(petal.x, petal.y);
    context.rotate(petal.rotation);
    context.scale(1, 1.25);
    context.beginPath();
    context.moveTo(0, -petal.size);
    context.bezierCurveTo(petal.size, -petal.size * 0.55, petal.size, petal.size * 0.75, 0, petal.size);
    context.bezierCurveTo(-petal.size, petal.size * 0.75, -petal.size, -petal.size * 0.55, 0, -petal.size);
    context.closePath();
    context.fillStyle = `rgba(255, 255, 255, ${petal.alpha})`;
    context.fill();
    context.restore();
  };

  const animate = () => {
    context.clearRect(0, 0, width, height);

    petals.forEach((petal, index) => {
      petal.y += petal.speedY;
      petal.x += petal.speedX + Math.sin(petal.sway) * 0.35;
      petal.sway += petal.swaySpeed;
      petal.rotation += petal.rotationSpeed;

      if (petal.y > height + 24 || petal.x < -40 || petal.x > width + 40) {
        petals[index] = spawnPetal(false);
      }

      drawPetal(petals[index]);
    });

    animationFrame = window.requestAnimationFrame(animate);
  };

  resize();
  for (let index = 0; index < petalCount; index += 1) {
    petals.push(spawnPetal(true));
  }

  window.addEventListener("resize", resize);
  animationFrame = window.requestAnimationFrame(animate);

  window.addEventListener("beforeunload", () => {
    window.cancelAnimationFrame(animationFrame);
  });
}
