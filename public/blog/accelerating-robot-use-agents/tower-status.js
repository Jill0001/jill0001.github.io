(() => {
  // Chapter boundaries use encoded frames from video/tower_planning/manifest.json.
  const fps = 24;
  let frame = 0;
  const chapters = [
    ['Build scene', 168],
    ['Collision check', 144],
    ['Preview approach', 144],
    ['Reach and grasp', 331],
    ['Plan carry', 84],
    ['Preview carry', 144],
    ['Carry and release', 202],
    ['Placed', 120]
  ].map(([title, frames]) => {
    const start = frame / fps;
    frame += frames;
    return {title, start, end: frame / fps, endFrame: frame};
  });

  // Model-response intervals after the tower falls in banana_in_any_19.
  const thinkingIntervals = [
    [21.114958, 25.977436],
    [30.046476, 33.125206],
    [38.169570, 42.661332],
    [44.556959, 47.092091],
    [50.175837, 52.950820]
  ];

  function attachStatus(feed, statusAt, useFrameTime = false) {
    const video = feed.querySelector('video');
    const footage = feed.querySelector('.tower-footage');
    const viewport = feed.querySelector('.tower-status-viewport');
    const label = viewport.querySelector('.tower-status-label');

    function position() {
      const box = video.getBoundingClientRect();
      const parent = footage.getBoundingClientRect();
      const width = video.videoWidth || Number(video.getAttribute('width'));
      const height = video.videoHeight || Number(video.getAttribute('height'));
      const scale = Math.min(box.width / width, box.height / height);
      const imageWidth = width * scale;
      const imageHeight = height * scale;
      Object.assign(viewport.style, {
        left: `${box.left - parent.left + (box.width - imageWidth) / 2}px`,
        top: `${box.top - parent.top + (box.height - imageHeight) / 2}px`,
        width: `${imageWidth}px`,
        height: `${imageHeight}px`
      });
    }

    function render(time = video.currentTime) {
      const status = statusAt(time, video);
      label.hidden = !status;
      if (status && label.textContent !== status) label.textContent = status;
    }

    for (const event of ['loadedmetadata', 'timeupdate', 'seeking', 'seeked', 'ended']) {
      video.addEventListener(event, () => render());
    }
    video.addEventListener('loadedmetadata', position);
    const resize = new ResizeObserver(position);
    resize.observe(video);
    resize.observe(footage);
    document.addEventListener('fullscreenchange', position);
    video.requestVideoFrameCallback(function onFrame(now, metadata) {
      render(useFrameTime ? metadata.mediaTime : video.currentTime);
      video.requestVideoFrameCallback(onFrame);
    });
    position();
    render();
  }

  attachStatus(document.querySelector('#tower-planning-film'), time => {
    // Presented frame timestamps are rounded to microseconds by the browser.
    const decodedFrame = Math.floor((time + .000001) * fps);
    return chapters.find(chapter => decodedFrame < chapter.endFrame)?.title || chapters.at(-1).title;
  }, true);

  attachStatus(document.querySelector('#tower-collision-film'), (time, video) => (
    !video.ended && thinkingIntervals.some(([start, end]) => time >= start && time < end)
      ? 'Agent thinking\nafter the tower falls'
      : ''
  ));
})();
