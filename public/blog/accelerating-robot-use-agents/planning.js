for (const player of document.querySelectorAll('.tower-player, .planning-recording')) {
  const frame = player.querySelector('.task-film-player');
  const master = frame.querySelector('video[data-review-clock]');
  const follower = [...frame.querySelectorAll('video')].find(video => video !== master);
  const feeds = [...frame.querySelectorAll('.tower-feed, .tray-view')];
  const controls = frame.querySelector('.task-film-controls');
  const toggle = frame.querySelector('.task-film-toggle');
  const expand = frame.querySelector('.task-film-expand');
  const timelines = [...frame.querySelectorAll('input[type="range"]')].map(input => ({
    input, video: input.closest('.tower-feed')?.querySelector('video') || master
  }));
  const elapsed = frame.querySelector('[data-elapsed]');
  const duration = frame.querySelector('[data-duration]');
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const loop = player.hasAttribute('data-loop');
  const autoplay = player.hasAttribute('data-autoplay');
  let wantsPlayback = autoplay || (loop && !preference.matches);
  let started = false;
  let visible = false;
  let autoplayTimer;

  if (toggle.classList.contains('tower-replay-control')) {
    const pair = frame.querySelector('.tower-feeds, .tray-views');
    const positionToggle = () => {
      const bounds = pair.getBoundingClientRect();
      const [first, second] = feeds.map(feed => feed.querySelector('video').getBoundingClientRect());
      const stacked = Math.abs(first.top - second.top) > 2;
      const x = stacked ? (first.left + first.right) / 2 : (first.right + second.left) / 2;
      const y = stacked ? (first.bottom + feeds[1].getBoundingClientRect().top) / 2 : (first.top + first.bottom) / 2;
      toggle.style.left = (x - bounds.left) + 'px';
      toggle.style.top = (y - bounds.top) + 'px';
    };
    const observer = new ResizeObserver(positionToggle);
    observer.observe(pair);
    for (const feed of feeds) observer.observe(feed);
  }

  function clock(seconds) {
    const whole = Math.floor(seconds);
    return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
  }

  function tenths(seconds) {
    return (Math.round(seconds * 10) / 10).toFixed(1);
  }

  function render() {
    const time = master.currentTime;
    for (const {input, video} of timelines) {
      const length = Number.isFinite(video.duration) ? video.duration : Number(input.max);
      const position = Math.min(time, length);
      input.max = length;
      input.value = position;
      input.style.setProperty('--played', (100 * position / length) + '%');
      const label = input.closest('.tower-feed')
        ? tenths(position) + ' seconds of ' + tenths(length)
        : clock(position) + ' of ' + clock(length);
      input.setAttribute('aria-valuetext', label);
    }
    if (elapsed) {
      elapsed.textContent = clock(time);
      duration.textContent = clock(Number(timelines[0].input.max));
    }
    toggle.textContent = master.ended ? 'Replay' : master.paused ? 'Play' : 'Pause';
    toggle.setAttribute('aria-label', toggle.textContent + (follower ? ' both recordings' : ' recording'));
    toggle.setAttribute('aria-pressed', String(!master.paused));
    for (const feed of feeds) {
      const output = feed.querySelector('output');
      const length = feed.querySelector('video').duration;
      if (output && Number.isFinite(length)) output.textContent = tenths(Math.min(length, time)) + ' s' + (output.hasAttribute('data-elapsed-only') ? '' : ' / ' + tenths(length) + ' s');
      const finish = feed.querySelector('[data-finish]');
      if (!finish) continue;
      const endTime = finish.querySelector('[data-end-time]');
      if (endTime && Number.isFinite(length)) endTime.textContent = clock(length);
      finish.hidden = !Number.isFinite(length) || time < length;
    }
  }

  function follow() {
    if (!follower || !Number.isFinite(follower.duration)) return;
    const time = Math.min(Math.max(0, follower.duration - .001), master.currentTime);
    const stopped = master.paused || master.seeking || master.readyState < 3 || master.currentTime >= follower.duration;
    if (Math.abs(follower.currentTime - time) > (stopped ? .001 : .08)) follower.currentTime = time;
    if (stopped) follower.pause();
    else if (follower.paused && !follower.ended) follower.play().catch(() => {});
  }

  function playRecording() {
    clearTimeout(autoplayTimer);
    wantsPlayback = true;
    if (master.ended) {
      master.currentTime = 0;
      follow();
      render();
    }
    master.play().catch(error => {
      if (error.name !== 'AbortError') wantsPlayback = false;
      render();
    });
  }

  function checkVisibility() {
    clearTimeout(autoplayTimer);
    if (!visible || document.hidden) player.suspendRecording();
    else if (wantsPlayback) {
      if (started || autoplay) playRecording();
      else autoplayTimer = setTimeout(playRecording, 1800);
    }
  }

  function seek(time) {
    clearTimeout(autoplayTimer);
    started = true;
    master.preload = 'auto';
    master.currentTime = time;
    follow();
    render();
  }

  player.suspendRecording = () => {
    clearTimeout(autoplayTimer);
    master.pause();
    follower?.pause();
    render();
  };
  player.pauseRecording = () => {
    wantsPlayback = false;
    player.suspendRecording();
  };
  player.restoreReviewTime = time => {
    player.pauseRecording();
    seek(time);
  };
  toggle.addEventListener('click', () => {
    if (master.paused) playRecording();
    else player.pauseRecording();
  });
  for (const {input} of timelines) {
    input.addEventListener('input', () => {
      seek(input.valueAsNumber);
      if (wantsPlayback && visible && master.paused) playRecording();
    });
  }

  if (expand && document.fullscreenEnabled) {
    expand.hidden = false;
    expand.addEventListener('click', () => {
      const change = document.fullscreenElement === frame ? document.exitFullscreen() : frame.requestFullscreen();
      change.catch(() => {});
    });
    document.addEventListener('fullscreenchange', () => {
      const text = document.fullscreenElement === frame ? 'Exit full screen' : 'Enter full screen';
      expand.setAttribute('aria-label', text);
      expand.title = text;
    });
  }

  for (const video of frame.querySelectorAll('video')) {
    video.controls = false;
    video.defaultPlaybackRate = video.playbackRate = Number(player.dataset.speed || 1);
  }
  master.loop = loop;
  master.addEventListener('playing', () => { started = true; });
  master.addEventListener('ended', () => { wantsPlayback = false; });
  for (const event of ['loadedmetadata','timeupdate','playing','pause','seeking','seeked','ended','waiting']) {
    master.addEventListener(event, () => { follow(); render(); });
  }
  follower?.addEventListener('loadedmetadata', () => { follow(); render(); });
  preference.addEventListener('change', () => {
    if (preference.matches && !autoplay) player.pauseRecording();
  });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    checkVisibility();
  }, {threshold:.2}).observe(frame);
  document.addEventListener('visibilitychange', checkVisibility);
  if (controls) controls.hidden = false;
  toggle.hidden = false;
  render();
}

{
  const film = document.getElementById('planning-track-video');
  const captions = film.querySelector('track').track;
  const label = film.querySelector('.tray-cue');
  captions.mode = 'hidden';
  captions.addEventListener('cuechange', () => {
    const cue = captions.activeCues[0];
    if (cue) label.textContent = cue.text;
  });
}

const collisionFigure = document.getElementById("collision-demo");
new IntersectionObserver(([entry], observer) => {
  if (!entry.isIntersecting) return;
  observer.disconnect();
  import("./collision.js").then(module => module.showApproaches(collisionFigure)).catch(error => console.error(error));
}, {rootMargin:"300px"}).observe(collisionFigure);

{
  const workflow = document.getElementById('packing-workflow');
  const tablist = workflow.querySelector('[role="tablist"]');
  const tabs = [...tablist.querySelectorAll('[role="tab"]')];
  const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));
  const pager = workflow.querySelector('.packing-pager');
  const previous = pager.querySelector('[data-packing-previous]');
  const next = pager.querySelector('[data-packing-next]');
  let current = -1;

  function labelPager(button, index, direction) {
    button.hidden = !tabs[index];
    if (button.hidden) return;
    const name = tabs[index].lastElementChild.textContent;
    button.querySelector('strong').textContent = name;
    button.setAttribute('aria-label', direction + ' step, ' + name);
  }

  function select(index) {
    if (current === index) return;
    if (current !== -1) {
      for (const film of panels[current].querySelectorAll('.task-film')) {
        if (film.hasAttribute('data-autoplay')) film.suspendRecording();
        else film.pauseRecording();
      }
    }
    current = index;
    for (const [i, tab] of tabs.entries()) {
      tab.setAttribute('aria-selected', String(i === current));
      tab.tabIndex = i === current ? 0 : -1;
      panels[i].hidden = i !== current;
    }
    labelPager(previous, current - 1, 'Previous');
    labelPager(next, current + 1, 'Next');
  }

  function navigate(index, scrollToTabs = false) {
    select(index);
    const fragment = '#' + panels[index].id;
    if (location.hash !== fragment) history.pushState(history.state, '', fragment);
    tabs[index].focus({preventScroll:true});
    if (scrollToTabs) tablist.scrollIntoView({block:'start'});
  }

  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener('click', () => navigate(index));
  }
  tablist.addEventListener('keydown', event => {
    const destinations = {
      ArrowLeft: (current - 1 + tabs.length) % tabs.length,
      ArrowRight: (current + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1
    };
    if (!(event.key in destinations)) return;
    event.preventDefault();
    navigate(destinations[event.key]);
  });
  previous.addEventListener('click', () => navigate(current - 1, true));
  next.addEventListener('click', () => navigate(current + 1, true));

  function reveal(target) {
    const panel = target?.closest('.packing-panel');
    const index = panel ? panels.indexOf(panel) : tabs.indexOf(target);
    if (index !== -1) select(index);
    else if (target?.id === 'planning-heading' || target?.id === 'world-model') select(0);
  }

  function openFragment() {
    const target = document.getElementById(location.hash.slice(1));
    if (!location.hash) select(0);
    if (!target) return;
    reveal(target);
    if (target.closest('.packing-panel')) target.scrollIntoView({block:'start'});
  }

  document.addEventListener('review-locate', event => reveal(event.target));
  window.addEventListener('hashchange', openFragment);
  tablist.hidden = false;
  pager.hidden = false;
  select(0);
  openFragment();
}
