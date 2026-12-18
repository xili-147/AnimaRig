const deck = document.querySelector("#deck");
const slides = Array.from(deck.querySelectorAll(".slide"));
const previous = deck.querySelector("#prev");
const next = deck.querySelector("#next");
const count = deck.querySelector("output");
let current = 0;
let touchStart;

function fitDeck() {
  const scale = Math.min(window.innerWidth / deck.offsetWidth, window.innerHeight / deck.offsetHeight);
  deck.style.setProperty("--fit", scale);
}

function showSlide(index, updateUrl = true) {
  current = Math.min(Math.max(index, 0), slides.length - 1);
  slides.forEach((slide, position) => slide.classList.toggle("is-active", position === current));
  previous.disabled = current === 0;
  next.disabled = current === slides.length - 1;
  count.textContent = String(current + 1).padStart(2, "0") + " / " + slides.length;
  if (updateUrl) {
    history.replaceState(null, "", "#" + slides[current].id);
  }
}

function followHash() {
  const match = location.hash.match(/^#(?:slide-)?(\d+)$/);
  showSlide(match ? Number(match[1]) - 1 : 0, false);
}

previous.addEventListener("click", () => showSlide(current - 1));
next.addEventListener("click", () => showSlide(current + 1));
window.addEventListener("resize", fitDeck);
window.addEventListener("hashchange", followHash);
window.addEventListener("keydown", event => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const targets = {
    ArrowLeft: current - 1,
    PageUp: current - 1,
    ArrowRight: current + 1,
    PageDown: current + 1,
    " ": current + (event.shiftKey ? -1 : 1),
    Home: 0,
    End: slides.length - 1
  };
  if (Object.hasOwn(targets, event.key)) {
    event.preventDefault();
    showSlide(targets[event.key]);
  }
});

deck.addEventListener("touchstart", event => {
  touchStart = event.touches.length === 1 ? event.touches[0] : null;
}, { passive: true });

deck.addEventListener("touchend", event => {
  if (!touchStart) return;
  const end = event.changedTouches[0];
  const distance = end.clientX - touchStart.clientX;
  if (Math.abs(distance) > 45 && Math.abs(distance) > Math.abs(end.clientY - touchStart.clientY)) {
    showSlide(current - Math.sign(distance));
  }
  touchStart = null;
}, { passive: true });

fitDeck();
followHash();
