{
  const examples = document.getElementById('sequence-examples');
  const tablist = examples.querySelector('[role="tablist"]');
  const tabs = [...tablist.querySelectorAll('[role="tab"]')];
  const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));
  let current = 0;

  function select(index) {
    current = index;
    tabs.forEach((tab, item) => {
      const selected = item === index;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      panels[item].hidden = !selected;
      if (!selected) panels[item].querySelector('.sequence-comparison').pauseRecording();
    });
  }

  function reveal(target) {
    const panel = target?.closest('.sequence-case');
    const index = panel ? panels.indexOf(panel) : tabs.indexOf(target);
    if (index >= 0) select(index);
  }

  tabs.forEach((tab, index) => tab.addEventListener('click', () => select(index)));
  tablist.addEventListener('keydown', event => {
    const destinations = {
      ArrowLeft: (current - 1 + tabs.length) % tabs.length,
      ArrowRight: (current + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1
    };
    if (!(event.key in destinations)) return;
    event.preventDefault();
    select(destinations[event.key]);
    tabs[current].focus();
  });
  examples.addEventListener('review-locate', event => reveal(event.target));
  window.addEventListener('hashchange', () => reveal(document.getElementById(location.hash.slice(1))));
  select(0);
  reveal(document.getElementById(location.hash.slice(1)));
}

{
  const original = JSON.parse(document.getElementById('banana-original-data').textContent);
  const accelerated = JSON.parse(document.getElementById('banana-trace-data').textContent);
  const turns = original.toolSpans.slice(6, 21);
  const originalStart = original.toolSpans[5].end;
  const originalEnd = turns.at(-1).end;
  const commands = original.calls.filter(call => call.start >= originalStart && call.end <= originalEnd);
  const measure = accelerated.events.find(event => event.id === 'measure');
  const grasp = accelerated.events.find(event => event.id === 'grasp');
  const actions = accelerated.timings.filter(step => step.start >= grasp.start && step.end <= grasp.end);

  function originalPhase(time) {
    const next = turns.findIndex(span => time < span.end);
    const index = next === -1 ? turns.length - 1 : next;
    const turn = turns[index];
    const command = commands.find(call => time >= call.start && time < call.end);
    const waiting = time < turn.start;
    let kind, label;
    if (command) {
      if (command.tool === 'frames') {
        kind = 'camera'; label = 'Capture images';
      } else if (command.tool === 'gripper') {
        kind = 'gripper'; label = 'Close gripper';
      } else {
        kind = 'arm';
        if (command.tool === 'move_delta') label = 'Lift banana';
        else if (command.request.mode === 'plan') label = 'Approach banana';
        else label = 'Lower gripper';
      }
    } else if (waiting) {
      kind = 'model'; label = 'Waiting for model reply';
    } else if (turn.tool === 'view_image') {
      kind = 'camera'; label = 'Read camera images';
    } else {
      kind = 'tool';
      label = turn.tool === 'write_stdin' ? 'Check progress' : 'Process request';
    }
    return {kind, waiting, label, turn: index + 7};
  }

  function acceleratedPhase(time) {
    const action = actions.find(step => time >= step.start && time < step.end);
    const depth = grasp.remeasurement;
    let kind, label;
    if (time < grasp.start) {
      kind = 'model'; label = 'Waiting for model reply';
    } else if (action) {
      kind = action.kind; label = action.label;
    } else if (time >= depth.start && time < depth.end) {
      kind = 'camera'; label = 'Measuring wrist depth';
    } else {
      kind = 'tool'; label = 'Processing the run';
    }
    return {kind, waiting: time < grasp.start, label, turn: 2};
  }

  function releasePhases(starts) {
    return {
      start: 0,
      intervals: starts.map(([start]) => ({start, end: start})),
      classify(time) {
        const label = starts.findLast(([start]) => time >= start)[1];
        return {kind: label === 'Waiting for model reply' ? 'model' : 'work', label};
      }
    };
  }

  const comparisons = [
    {
      id: 'grasp-turn-film',
      lanes: {
        original: {start: originalStart, intervals: [...turns, ...commands], classify: originalPhase},
        accelerated: {start: measure.end, intervals: [grasp, grasp.remeasurement, ...actions], classify: acceleratedPhase}
      }
    },
    {
      id: 'batching-figure',
      lanes: {
        original: releasePhases([[0, 'Open gripper'], [1.556, 'Waiting for model reply'],
          [10.774, 'Lift clear'], [15.086, 'Waiting for model reply'], [32.571, 'Move aside']]),
        accelerated: releasePhases([[0, 'Open gripper'], [1.794, 'Lift clear'], [3.854, 'Move aside']])
      }
    }
  ];

  for (const comparison of comparisons) {
    const figure = document.getElementById(comparison.id);
    const master = figure.querySelector('[data-review-clock]');
    const lanes = Object.entries(comparison.lanes).map(([key, source]) => {
      const feed = figure.querySelector('[data-sequence-lane="' + key + '"]');
      const track = feed.querySelector('.sequence-track');
      return {
        ...source, track,
        video: feed.querySelector('video'),
        action: feed.querySelector('.sequence-action'),
        output: feed.querySelector('.sequence-elapsed'),
        segments: track.querySelector('.sequence-segments'),
        axisEnd: track.querySelector('.sequence-axis').lastElementChild,
        fallbackDuration: Number(track.querySelector('input').max),
        phases: []
      };
    });

    function duration(lane) {
      return Number.isFinite(lane.video.duration) && lane.video.duration > 0
        ? lane.video.duration : lane.fallbackDuration;
    }

    function buildTrack(lane) {
      const end = duration(lane);
      const edges = [...new Set([0, end, ...lane.intervals.flatMap(span => [span.start, span.end])
        .map(time => time - lane.start).filter(time => time > 0 && time < end)])].sort((a, b) => a - b);
      const segments = document.createDocumentFragment();
      lane.phases = edges.slice(1).map((edge, index) => {
        const start = edges[index];
        const phase = lane.classify(lane.start + (start + edge) / 2);
        const segment = document.createElement('i');
        segment.dataset.phase = phase.kind === 'model' ? 'model' : 'work';
        segment.style.flexGrow = edge - start;
        segment.title = phase.label;
        segments.append(segment);
        return {...phase, end: edge};
      });
      lane.segments.replaceChildren(segments);
      lane.axisEnd.textContent = (Math.round(end * 10) / 10).toFixed(1) + ' s';
      lane.track.hidden = false;
    }

    function render() {
      const commonDuration = duration(lanes[0]);
      for (const lane of lanes) {
        const end = duration(lane);
        const elapsed = Math.min(master.currentTime, end);
        lane.track.style.setProperty('--coverage', (100 * end / commonDuration) + '%');
        lane.track.style.setProperty('--position', (100 * elapsed / commonDuration) + '%');
        const phase = elapsed >= end ? null : lane.phases.find(phase => elapsed < phase.end);
        const label = phase?.label || 'Finished';
        if (lane.action.textContent !== label) lane.action.textContent = label;
        lane.action.classList.toggle('is-waiting', phase?.kind === 'model');
        lane.action.title = phase?.turn
          ? 'Turn ' + phase.turn + (phase.waiting && phase.kind !== 'model' ? ' · Model also preparing a reply' : '')
          : label;
        lane.output.title = label;
      }
    }

    let animation;
    function advance() {
      render();
      if (!master.paused && !master.ended) animation = requestAnimationFrame(advance);
    }
    master.addEventListener('playing', () => { cancelAnimationFrame(animation); advance(); });
    master.addEventListener('pause', () => { cancelAnimationFrame(animation); render(); });
    for (const event of ['timeupdate', 'seeking', 'seeked', 'ended']) master.addEventListener(event, render);
    for (const lane of lanes) {
      buildTrack(lane);
      lane.video.addEventListener('loadedmetadata', () => { buildTrack(lane); render(); });
    }
    render();
  }
}
