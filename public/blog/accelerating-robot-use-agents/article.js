const contents = document.querySelector(".contents");
const contentsNav = contents.querySelector("nav");
const wideContents = matchMedia("(min-width: 73rem) and (min-height: 39rem)");
tocbot.init({
  tocElement: contentsNav,
  contentSelector: "#article",
  headingSelector: "h2[id], h3[id]",
  hasInnerContainers: true,
  collapseDepth: 2,
  headingsOffset: 88,
  scrollSmooth: false,
  disableTocScrollSync: true,
  orderedList: false
});
// Retain the stable passage IDs used by review notes on directory links.
for (const link of contentsNav.querySelectorAll("a")) {
  const heading = document.getElementById(link.hash.slice(1));
  const number = heading.querySelector('.section-number');
  if (number) {
    const label = link.textContent.slice(number.textContent.length);
    link.replaceChildren(number.cloneNode(true), document.createTextNode(label));
  }
  link.id = heading.dataset.tocId || "toc-" + heading.id;
  link.dataset.note = "";
}
function sizeContents() { contents.open = wideContents.matches; }
sizeContents();
wideContents.addEventListener("change", sizeContents);
contentsNav.addEventListener("click", event => {
  if (!wideContents.matches && event.target.closest("a")) contents.open = false;
});



{
  const figure = document.getElementById("reach-chart");
  const images = [...figure.querySelectorAll("[data-loop]")];
  for (const image of images) image.dataset.poster = image.getAttribute("src");
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  let visible = false;
  function update() {
    for (const image of images) {
      const src = !preference.matches && visible && !document.hidden ? image.dataset.loop : image.dataset.poster;
      if (image.getAttribute("src") !== src) image.src = src;
    }
  }
  preference.addEventListener("change", update);
  document.addEventListener("visibilitychange", update);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(figure);
}

(() => {
  const film = document.getElementById('robot-comparison-video');
  const player = film.querySelector('.task-film-player');
  const firstVideo = player.querySelector('video');
  const cover = player.querySelector('.task-film-cover');
  const preview = player.querySelector('.task-film-preview');
  const finish = player.querySelector('.task-film-finish');
  const toggle = player.querySelector('.task-film-toggle');
  const scrub = player.querySelector('input');
  const timeline = player.querySelector('.task-film-timeline');
  const segments = player.querySelector('.task-film-segments');
  const seekArea = player.querySelector('.task-film-seek');
  const acceleratedSegments = document.createElement('div');
  acceleratedSegments.className = 'task-film-accelerated';
  acceleratedSegments.setAttribute('role', 'group');
  acceleratedSegments.setAttribute('aria-label', 'AGP-Accelerate task timeline');
  for (const [system, name] of [['original', 'Original AGP'], ['accelerated', 'AGP-Accelerate']]) {
    const label = document.createElement('span');
    label.className = 'task-film-track-label';
    label.dataset.system = system;
    label.textContent = name;
    seekArea.append(label);
  }
  seekArea.append(acceleratedSegments);
  const chapterName = player.querySelector('.task-film-name');
  const count = player.querySelector('.task-film-count');
  const position = player.querySelector('.task-film-position');
  const expand = player.querySelector('.task-film-expand');
  const lanes = [...player.querySelectorAll('.task-film-lanes > div')];
  const duration = Number(scrub.max);
  const tasks = [...player.querySelectorAll('.task-film-jumps button')].map((button, index) => {
    const video = index ? firstVideo.cloneNode(false) : firstVideo;
    const path = 'media/five-task-camera-' + button.dataset.film;
    if (index) {
      video.removeAttribute('poster');
      video.src = path + '.mp4';
    }
    video.controls = false;
    video.muted = true;
    return {video, button, index, name: button.dataset.name,
      start: Number(button.dataset.frame) / 30,
      seconds: [Number(button.dataset.original), Number(button.dataset.accelerated)]};
  });
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  let active = tasks[0];
  let rendered;
  let pendingTime = 0;
  let selection = 0;
  let wantsPlayback = !preference.matches;
  let visible = false;
  let started = false;
  let coverTimer;

  function clock(seconds) {
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  }

  function prepare(task) {
    if (task.video.preload === 'none') task.video.preload = 'metadata';
  }

  function refresh() {
    if (rendered !== active) {
      rendered?.button.removeAttribute('aria-current');
      active.button.setAttribute('aria-current', 'step');
      chapterName.textContent = active.name;
      count.textContent = 'Task ' + (active.index + 1) + ' of ' + tasks.length;
      const seconds = Math.round(active.seconds[1]);
      finish.querySelector('strong').textContent = Math.floor(seconds / 60) + ' min ' + seconds % 60 + ' s';
      rendered = active;
    }
    const time = film.getReviewTime();
    const elapsed = Math.max(0, (time - active.start) * 8);
    finish.hidden = elapsed < active.seconds[1];
    for (const [i, lane] of lanes.entries()) {
      const done = elapsed >= active.seconds[i];
      lane.querySelector('output').textContent = clock(done ? Math.round(active.seconds[i]) : Math.floor(elapsed));
      lane.querySelector('.task-film-status').textContent = done ? 'Finished' : '';
    }
    scrub.value = time;
    seekArea.style.setProperty('--film-progress', time / duration);
    const at = clock(Math.floor(time));
    position.textContent = at + ' / ' + clock(Math.round(duration));
    scrub.setAttribute('aria-valuetext', active.name + ', ' + at + ' of the film');
    toggle.textContent = time >= duration - .001 ? 'Replay' : active.video.paused ? 'Play' : 'Pause';
  }

  film.getReviewTime = () => Math.min(duration, active.start + (active.video.readyState ? active.video.currentTime : pendingTime));

  function seek(time, showOpening = false) {
    clearTimeout(coverTimer);
    const currentSelection = ++selection;
    started = true;
    cover.hidden = true;
    const target = tasks.findLast(task => task.start <= time + .00001);
    prepare(target);
    if (target !== active) {
      const previous = active;
      previous.video.pause();
      previous.video.preload = 'metadata';
      active = target;
      previous.video.replaceWith(target.video);
    }
    pendingTime = Math.max(0, time - target.start);
    preview.hidden = !showOpening;
    if (showOpening) {
      preview.style.setProperty('--chapter-frame', (100 * target.index / (tasks.length - 1)) + '%');
      target.video.requestVideoFrameCallback?.(() => {
        if (selection === currentSelection) preview.hidden = true;
      });
    }
    active.video.preload = 'auto';
    if (Math.abs(active.video.currentTime - pendingTime) > .00001) active.video.currentTime = pendingTime;
    refresh();
  }

  function playFilm() {
    clearTimeout(coverTimer);
    wantsPlayback = true;
    if (film.getReviewTime() >= duration - .001) seek(0, true);
    const video = active.video;
    video.play().catch(error => {
      if (video !== active.video || error.name === 'AbortError') return;
      wantsPlayback = false;
      refresh();
    });
  }

  function maybePlay() {
    clearTimeout(coverTimer);
    if (!visible || document.hidden) active.video.pause();
    else if (wantsPlayback) {
      if (started) playFilm();
      else coverTimer = setTimeout(playFilm, 1800);
    }
  }

  const widths = tasks.map((task, i) => {
    const {button, video} = task;
    const segment = document.createElement('span');
    segment.style.background = button.style.getPropertyValue('--chapter-color');
    segments.append(segment);
    const acceleratedSegment = document.createElement('div');
    const bar = document.createElement('i');
    bar.style.width = (100 * task.seconds[1] / task.seconds[0]) + '%';
    bar.style.background = button.style.getPropertyValue('--chapter-color');
    bar.setAttribute('aria-hidden', 'true');
    acceleratedSegment.append(bar);
    acceleratedSegments.append(acceleratedSegment);
    button.setAttribute('aria-label', 'Play ' + task.name);
    for (const event of ['pointerenter', 'focus']) button.addEventListener(event, () => prepare(task));
    button.addEventListener('click', () => {
      seek(task.start, true);
      playFilm();
    });
    video.addEventListener('playing', () => {
      if (active !== task) return;
      started = true;
      cover.hidden = true;
      if (!video.requestVideoFrameCallback) preview.hidden = true;
    });
    video.addEventListener('ended', () => {
      if (active !== task) return;
      const next = tasks[i + 1];
      if (next && wantsPlayback) {
        seek(next.start, true);
        playFilm();
      } else { wantsPlayback = false; refresh(); }
    });
    for (const event of ['timeupdate', 'loadedmetadata', 'seeked', 'play', 'pause']) {
      video.addEventListener(event, () => {
        if (active !== task) return;
        refresh();
        if (!video.paused && tasks[i + 1] && video.duration - video.currentTime < 4) tasks[i + 1].video.preload = 'auto';
      });
    }
    return ((tasks[i + 1]?.start ?? duration) - task.start) + 'fr';
  });
  timeline.style.setProperty('--chapter-widths', widths.join(' '));

  film.restoreReviewTime = time => {
    wantsPlayback = false;
    active.video.pause();
    seek(time);
  };
  cover.addEventListener('click', playFilm);
  toggle.addEventListener('click', () => {
    if (active.video.paused) playFilm();
    else { wantsPlayback = false; active.video.pause(); }
  });
  scrub.addEventListener('input', () => {
    seek(scrub.valueAsNumber);
    if (wantsPlayback && active.video.paused) playFilm();
  });
  if (document.fullscreenEnabled) {
    expand.addEventListener('click', () => {
      if (document.fullscreenElement === player) document.exitFullscreen();
      else player.requestFullscreen();
    });
    document.addEventListener('fullscreenchange', () => {
      expand.setAttribute('aria-label', document.fullscreenElement === player ? 'Exit full screen' : 'Enter full screen');
    });
  } else expand.hidden = true;

  // Read one chapter header at a time; an explicit selection gets the connection first.
  function warmNext() {
    const next = tasks.find(task => task.video.preload === 'none');
    if (!next) return;
    if (started && active.video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
      active.video.addEventListener('canplay', warmNext, {once: true});
      return;
    }
    next.video.addEventListener('loadedmetadata', () => setTimeout(warmNext, 600), {once: true});
    prepare(next);
  }
  const warm = new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    setTimeout(warmNext, 450);
  }, {rootMargin: '1000px 0px'});
  warm.observe(player);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; maybePlay(); }, {threshold: .35}).observe(player);
  preference.addEventListener('change', () => { wantsPlayback = !preference.matches; maybePlay(); });
  document.addEventListener('visibilitychange', maybePlay);
  player.querySelector('.task-film-controls').hidden = false;
  timeline.hidden = false;
  cover.hidden = false;
  refresh();
})();

const failureLabels = [...document.querySelectorAll('.failure-tabs [data-count]')];
const failureTabs = failureLabels.filter(label => label.matches('[role="tab"]'));
const failureStack = document.querySelector('.failure-stack');
const failureLabelCount = failureLabels.reduce((sum, label) => sum + Number(label.dataset.count), 0);
const svgNamespace = 'http://www.w3.org/2000/svg';
const failureSlices = failureLabels.map(label => {
  const block = document.createElementNS(svgNamespace, 'g');
  block.id = label.id.replace(/^failure-(tab|label)-/, 'failure-segment-');
  block.classList.add('failure-block');
  block.dataset.family = label.dataset.family;
  block.style.setProperty('--group-color', label.style.getPropertyValue('--group-color'));
  block.innerHTML = '<path class="slice-top"/><path class="slice-side"/><rect class="slice-front"/>';
  if (label.matches('[role="tab"]')) {
    block.classList.add('is-selectable');
    block.addEventListener('click', () => {
      label.click();
      label.focus({preventScroll: true});
    });
  }
  // Paint lower slices first so each resting slice conceals the top face below it.
  failureStack.querySelector('.failure-blocks').prepend(block);
  const leader = document.createElementNS(svgNamespace, 'path');
  leader.style.setProperty('--group-color', label.style.getPropertyValue('--group-color'));
  failureStack.querySelector('.failure-leaders').append(leader);
  return {label, block, leader};
});

function drawFailureStack() {
  const {width, height} = failureStack.getBoundingClientRect();
  if (!width || !height) return;
  const depth = Math.min(13, width * .09);
  const rise = depth * .55;
  const left = Math.min(39, width * .23);
  const right = left + Math.min(100, width * .42);
  const inset = rise + 9;
  const stackHeight = height - 2 * inset;
  const active = failureLabels.findIndex(label => label.getAttribute('aria-selected') === 'true');
  let y = inset;
  failureSlices.forEach(({label, block, leader}, index) => {
    const sliceHeight = stackHeight * Number(label.dataset.count) / failureLabelCount;
    const selected = index === active;
    const pull = selected ? -depth * 1.7 : 0;
    const shift = selected ? rise * .48 : Math.sign(index - active) * rise;
    const [top, side, front] = block.children;
    top.setAttribute('d', `M${left} ${y} h${right - left} l${depth} ${-rise} H${left + depth} Z`);
    side.setAttribute('d', `M${right} ${y} l${depth} ${-rise} v${sliceHeight} l${-depth} ${rise} Z`);
    front.setAttribute('x', left);
    front.setAttribute('y', y);
    front.setAttribute('width', right - left);
    front.setAttribute('height', sliceHeight);
    block.classList.toggle('is-active', selected);
    block.style.transform = `translate(${pull}px, ${shift}px)`;

    const x1 = right + depth + pull;
    const y1 = y + sliceHeight / 2 - rise + shift;
    const y2 = height * (index + .5) / failureLabels.length;
    const distance = width - x1;
    leader.setAttribute('d', `M${x1} ${y1} C${x1 + distance * .48} ${y1},${width - distance * .36} ${y2},${width - 1} ${y2}`);
    leader.classList.toggle('is-active', selected);
    y += sliceHeight;
  });
}

new ResizeObserver(drawFailureStack).observe(failureStack);

function selectFailureTab(tab) {
  for (const choice of failureTabs) {
    const selected = choice === tab;
    choice.tabIndex = selected ? 0 : -1;
    choice.setAttribute('aria-selected', String(selected));
    const panel = document.getElementById(choice.getAttribute('aria-controls'));
    if (!selected) panel.querySelector('.reading-preview:popover-open')?.hidePopover();
    panel.hidden = !selected;
  }
  drawFailureStack();
}
for (const [index, tab] of failureTabs.entries()) {
  tab.addEventListener('click', () => selectFailureTab(tab));
  tab.addEventListener('keydown', event => {
    const keys = {ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: failureTabs.length - 1};
    if (!(event.key in keys)) return;
    event.preventDefault();
    const next = failureTabs[(keys[event.key] + failureTabs.length) % failureTabs.length];
    selectFailureTab(next);
    next.focus();
  });
}
for (const trigger of document.querySelectorAll('.term-reference')) {
  const preview = document.getElementById(trigger.getAttribute('aria-controls'));
  let pinned = false;
  let dismissTimer;
  const open = () => preview.matches(':popover-open');

  function position() {
    if (!open()) return;
    const rect = trigger.getBoundingClientRect();
    const gap = 6;
    const margin = 10;
    const below = window.innerHeight - rect.bottom - gap - margin;
    const above = rect.top - gap - margin;
    const aboveAnchor = below < preview.offsetHeight && above > below;
    const y = aboveAnchor ? rect.top - gap - preview.offsetHeight : rect.bottom + gap;
    preview.style.top = Math.max(margin, Math.min(y, window.innerHeight - margin - preview.offsetHeight)) + 'px';
    preview.style.left = Math.max(margin, Math.min(rect.left, document.documentElement.clientWidth - margin - preview.offsetWidth)) + 'px';
  }
  function show() {
    clearTimeout(dismissTimer);
    if (!open()) preview.showPopover({source: trigger});
    position();
  }
  function dismissAfterLeave() {
    clearTimeout(dismissTimer);
    dismissTimer = setTimeout(() => {
      if (!pinned && !trigger.matches(':hover, :focus-visible') && !preview.matches(':hover, :focus-within')) preview.hidePopover();
    }, 200);
  }
  trigger.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') show(); });
  trigger.addEventListener('focus', show);
  trigger.addEventListener('click', event => {
    event.preventDefault();
    if (pinned && open()) preview.hidePopover();
    else { pinned = true; show(); }
  });
  for (const element of [trigger, preview]) {
    element.addEventListener('pointerleave', dismissAfterLeave);
    element.addEventListener('focusout', event => {
      if (event.relatedTarget && event.relatedTarget !== trigger && !preview.contains(event.relatedTarget)) {
        pinned = false;
        preview.hidePopover();
      }
    });
  }
  preview.addEventListener('pointerenter', () => clearTimeout(dismissTimer));
  preview.querySelector('[data-close-preview]').addEventListener('click', () => {
    trigger.focus({preventScroll:true});
    preview.hidePopover();
  });
  preview.addEventListener('beforetoggle', event => {
    trigger.setAttribute('aria-expanded', String(event.newState === 'open'));
    if (event.newState === 'closed') pinned = false;
  });
  window.addEventListener('resize', position);
  window.addEventListener('scroll', position, {passive:true});
}

function revealReadingPreview(target) {
  const preview = target.closest('.reading-preview');
  if (!preview) return;
  const trigger = document.querySelector(`.term-reference[aria-controls="${preview.id}"]`);
  trigger.scrollIntoView({block:'center'});
  if (!preview.matches(':popover-open')) trigger.click();
}
document.addEventListener('review-locate', event => revealReadingPreview(event.target));

function revealLinkedFailure(hash) {
  const target = document.getElementById(hash.slice(1));
  const panel = target?.closest('.failure-case[role="tabpanel"]');
  if (!panel) return;
  if (panel.hidden) selectFailureTab(document.getElementById(panel.getAttribute('aria-labelledby')));
  const details = target.closest('details');
  if (details) details.open = true;
  if (target.closest('.reading-preview')) revealReadingPreview(target);
  else target.scrollIntoView();
}
window.addEventListener('hashchange', () => revealLinkedFailure(location.hash));
revealLinkedFailure(location.hash);
