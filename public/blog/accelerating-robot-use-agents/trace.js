{
  const trace = document.querySelector('#banana-trace');
  if (trace) setupBananaTrace(trace);
}

function setupBananaTrace(trace) {
  const { duration, preparation, events, comments, timings } = JSON.parse(document.querySelector('#banana-trace-data').textContent);
  const original = JSON.parse(document.querySelector('#banana-original-data').textContent);
  const find = (name, scope = trace) => scope.querySelector(`[data-banana-${name}]`);
  const play = find('play');
  const calls = events.filter((event) => event.tool);
  const [baseline, accelerated] = [...trace.querySelectorAll('[data-trace-run]')].map((panel, index) => {
    const context = trace.querySelector(`[data-trace-log="${panel.dataset.traceRun}"]`);
    return {
      input: panel.querySelector('input'),
      elapsed: panel.querySelector('output'),
      finish: find('finish', panel),
      status: panel.querySelector('.banana-trace__where'),
      track: find('track', panel),
      log: context.querySelector('.banana-trace__log'),
      rows: find('rows', context),
      video: find('video', panel),
      duration: index === 0 ? original.duration : duration,
      galleries: [],
    };
  });
  const runs = [baseline, accelerated];
  for (const run of runs) run.finish.querySelector('strong').textContent = clock(run.duration);
  const { rows } = accelerated;
  const motionSteps = [];
  const measuredEvidence = [];
  const originalPhases = [];
  const turnPhases = [];
  let focusedMotion;
  let frame = 0;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let wantsPlayback = !reducedMotion.matches;
  let hasStarted = false;
  let elapsedTime = 0;
  let selectedCamera;

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function centiseconds(seconds) {
    return Math.round(Math.round(seconds * 1000) / 10);
  }

  function clock(seconds) {
    return (centiseconds(seconds) / 100).toFixed(2) + ' s';
  }

  function note(element, id, label) {
    element.id = id;
    element.dataset.note = '';
    element.dataset.label = label;
  }

  function toolTag(name, isCommand = false) {
    const tag = node('code', '', 'banana-trace__function');
    if (isCommand) {
      const icon = node('img');
      icon.src = 'media/banana-python-logo.svg';
      icon.alt = '';
      tag.append(icon);
    }
    const category = isCommand ? 'Python CLI' : ['exec_command', 'write_stdin'].includes(name) ? 'Execution tool' : name === 'view_image' ? 'Image tool' : 'MCP tool';
    tag.append(node('span', name), node('small', category));
    return tag;
  }

  function markPoints(layer, shot, points) {
    for (const [n, { label, markerLabel, uv }] of points.entries()) {
      const marker = node('span', '', 'banana-trace__point');
      marker.append(node('span', markerLabel ?? label));
      marker.dataset.marker = n;
      marker.style.setProperty('--u', `${uv[0] / shot.width * 100}%`);
      marker.style.setProperty('--v', `${uv[1] / shot.height * 100}%`);
      layer.append(marker);
    }
  }

  function depthFrame(shot, points) {
    const frame = node('div', '', 'banana-trace__frame banana-request-frame');
    const photo = node('img');
    photo.src = shot.src;
    photo.width = shot.width;
    photo.height = shot.height;
    photo.alt = shot.alt + '. ' + points.map(p => p.label + ' at pixel ' + p.uv.join(', ')).join('. ');
    const layer = node('div', '', 'banana-trace__points');
    layer.setAttribute('aria-hidden', 'true');
    markPoints(layer, shot, points);
    frame.append(photo, layer);
    return frame;
  }

  function addAttachment(event, box, run = accelerated) {
    const { images } = event;
    const media = node('div', '', 'banana-trace__media');
    const group = node('div', '', 'banana-trace__thumbnails');
    const imageFrame = node('div', '', 'banana-trace__frame');
    const photo = node('img');
    const annotation = node('div', '', 'banana-trace__points');
    const caption = node('p', '', 'banana-trace__image-caption');
    const preview = node('div', '', 'banana-trace__preview');
    const close = node('button', '×');
    close.setAttribute('aria-label', 'Close enlarged image');
    close.type = 'button';
    photo.loading = 'lazy';
    annotation.setAttribute('aria-hidden', 'true');
    imageFrame.append(photo, annotation);
    preview.append(close, imageFrame, caption);
    preview.hidden = true;
    media.append(group, preview);
    group.setAttribute('aria-label', `${images.length} image${images.length === 1 ? '' : 's'}`);
    const buttons = images.map((shot, imageIndex) => {
      const button = node('button');
      button.type = 'button';
      button.setAttribute('aria-expanded', 'false');
      const thumb = node('img');
      thumb.src = shot.src.startsWith('media/banana-03/depth_of_') ? shot.src : shot.thumbnail;
      thumb.width = shot.width;
      thumb.height = shot.height;
      thumb.loading = 'lazy';
      thumb.alt = '';
      const tile = node('span', '', 'banana-depth-tile');
      tile.append(thumb);
      if (shot.points) {
        const markers = node('span', '', 'banana-trace__points');
        markers.setAttribute('aria-hidden', 'true');
        markPoints(markers, shot, shot.points);
        tile.append(markers);
      }
      button.append(tile, node('span', shot.label));
      button.addEventListener('click', () => {
        if (index === imageIndex) hide();
        else {
          pause();
          seek(event.end, box.closest('.banana-trace__row'));
          show(imageIndex);
        }
      });
      return button;
    });
    group.append(...buttons);
    let index = -1;

    function hide() {
      const button = buttons[index];
      preview.hidden = true;
      index = -1;
      button?.setAttribute('aria-expanded', 'false');
      button?.focus({preventScroll: true});
    }

    function show(i) {
      index = i;
      const shot = images[index];
      selectedCamera = shot.src;
      preview.hidden = false;
      photo.src = shot.src;
      photo.alt = shot.alt;
      photo.width = shot.width;
      photo.height = shot.height;
      for (const [n, button] of buttons.entries()) button.setAttribute('aria-expanded', String(n === index));
      annotation.replaceChildren();
      const points = shot.points;
      if (points) {
        markPoints(annotation, shot, points);
      }
      caption.textContent = points ? points.map(p => `${p.label} at pixel (${p.uv.join(', ')})`).join(' · ') : shot.label;
      if (shot.src.startsWith('media/banana-03/depth_of_')) {
        const full = node('a', 'Open full-size depth image');
        full.href = shot.src;
        full.target = '_blank';
        full.rel = 'noopener';
        caption.append(' ', full);
      }
    }

    close.addEventListener('click', hide);
    preview.addEventListener('keydown', (keyboardEvent) => {
      if (keyboardEvent.key === 'Escape') hide();
    });
    run.galleries.push({event, preview, media, show, selected: () => images[Math.max(0, index)].src});
    box.append(media);
  }

  function addArmState(box, event) {
    if (!event.state) return;
    const { gripper, gap_mm, tcp } = event.state;
    const position = tcp.slice(0, 3).map((coordinate) => (coordinate * 100).toFixed(1)).join(', ');
    const state = `Gripper ${gripper}, opening ${gap_mm.toFixed(1)} mm. Gripper position (${position}) cm in the robot base frame.`;
    box.append(node('p', state, 'banana-trace__state'));
  }

  function addResponseFields(box, response) {
    const fields = node('dl', '', 'banana-trace__fields');
    function field(label, value) {
      if (value === null || value === undefined || value === '') return;
      const row = node('div');
      row.append(node('dt', label), node('dd', String(value)));
      fields.append(row);
    }
    field('OK', response.ok);
    field('Process session', response.session_id);
    field('Script status', response.script_status);
    field('Capture', response.capture);
    const position = response.ee_pose?.position;
    if (position) field('Gripper position', [position.x, position.y, position.z].map(v => (100 * v).toFixed(1)).join(', ') + ' cm in the base frame');
    const opening = response.gripper_width_m ?? response.width_m;
    if (opening !== undefined) field('Gripper opening', (opening * 1000).toFixed(1) + ' mm');
    field('Motion enabled', response.motion_enabled ?? response.health?.motion_enabled);
    field('Robot state', response.health?.state);
    field('Bridge state', response.bridge_state);
    field('Safety state', response.safety_state);
    field('Command status', response.bridge_status);
    if (response.duration_s !== undefined) field('Duration', response.duration_s + ' s');
    field('Target reached', response.target_reached);
    field('Error', response.error);
    for (const [camera, files] of Object.entries(response.files || {})) {
      field(camera + ' RGB', files.rgb);
      field(camera + ' depth', files.depth_npy);
    }
    field('Agent assessment', response.agent_claim);
    field('Observation', response.observation_id);
    if (fields.children.length) box.append(fields);
  }

  function entry(at, title, kind, id, target = rows) {
    const row = node('li', '', 'banana-trace__row');
    row.dataset.bananaTime = at;
    row.dataset.progress = 'upcoming';
    const time = node('time', clock(at));
    time.dateTime = `PT${at}S`;
    const box = node('div', '', 'banana-trace__entry');
    box.dataset.kind = kind;
    note(box, id, title);
    box.append(node('strong', title, 'banana-trace__speaker'));
    const stamp = node('div', '', 'banana-trace__stamp');
    stamp.append(time);
    row.append(stamp, box);
    target.append(row);
    return { row, box };
  }

  function addPoints(box, points) {
    const table = node('table', '', 'banana-trace__measurements');
    const head = table.createTHead().insertRow();
    for (const label of ['Measured point', 'Robot base XYZ (cm)']) {
      const cell = node('th', label);
      cell.scope = 'col';
      head.append(cell);
    }
    const body = table.createTBody();
    for (const { label, xyz } of points) {
      const row = body.insertRow();
      row.insertCell().textContent = label;
      row.insertCell().textContent = xyz.map((coordinate) => Number((coordinate * 100).toFixed(2))).join(', ');
    }
    box.append(table);
  }

  function addMotionSequence(event, actions) {
    const { box } = entry(actions[0].start, 'Robot actions', 'motion', `banana-sequence-${event.id}`);
    box.querySelector('strong').append(node('small', event.label));
    const list = node('ol', '', 'banana-motion-steps');
    for (const {label, start, end, shot, point, detail} of actions) {
      const item = node('li');
      const id = Math.round((start - preparation.policyStart) * 1000);
      note(item, `banana-action-${id}`, label);
      item.dataset.stepTime = start;
      item.append(
        node('span', label, 'banana-step-label'),
        node('small', `${start.toFixed(2)} to ${clock(end)}`),
        node('strong', end - start < .05 ? '<0.1 s' : `${(end - start).toFixed(1)} s`)
      );
      const evidence = shot ? depthFrame(shot, [{...point, label: 'A'}]) :
        detail ? node('p', detail, 'banana-step-detail') : null;
      if (evidence) {
        evidence.hidden = true;
        item.append(evidence);
        measuredEvidence.push({start, element: evidence});
      }
      list.append(item);
      motionSteps.push({start, end, item});
    }
    box.append(list);

  }

  function agentTurn(run, start, sent, id, tokens) {
    const {box} = entry(start, 'Agent', 'turn', id, run.rows);
    const heading = box.querySelector('.banana-trace__speaker');
    heading.append(node('small', 'Duration ' + clock(sent - start), 'trace-turn-elapsed'));
    if (Number.isInteger(tokens) && tokens > 0) {
      heading.append(node('small', tokens + ' reasoning tokens', 'trace-turn-tokens'));
    }
    return box;
  }

  function turnPhase(box, at, title, id) {
    const part = node('div', '', 'trace-turn-phase');
    part.dataset.turnTime = at;
    if (id) note(part, id, title);
    const heading = node('strong', title, 'trace-turn-phase-head');
    const content = node('div', '', 'trace-turn-content');
    part.append(heading, content);
    box.append(part);
    turnPhases.push({at, element:part});
    return content;
  }

  function agentMessage(box, message, id, title = 'Reasoning') {
    const part = turnPhase(box, message.at, title, id);
    const words = node('blockquote', '', 'trace-agent-words');
    for (const piece of message.text.split(/(`[^`]+`)/g)) {
      words.append(piece.startsWith('`') && piece.endsWith('`') ? node('code', piece.slice(1, -1)) : piece);
    }
    part.append(words);
  }

  function addRequest(box, event) {
    const part = turnPhase(box, event.start, 'Tool call', 'banana-request-' + event.id);
    part.append(toolTag(event.tool));
    part.append(node('p', event.description));
    if (event.tool === 'measure') {
      const points = event.points.map(({label, markerLabel, uv}) => ({label, markerLabel, uv}));
      const shot = {...events[0].images[0], label:'Agent’s pixels on the opening overhead image', points};
      addAttachment({start:event.start, end:event.start, images:[shot]}, part);
    }
  }

  function addResult(event) {
    const { tool } = event;
    const { box } = entry(event.end, 'Tool reply', 'result', `banana-stage-${event.id}`);
    box.querySelector('.banana-trace__speaker').append(toolTag(tool));
    box.dataset.label = `Reply from ${tool}()`;
    if (event.points) addPoints(box, event.points);
    addArmState(box, event);
    if (event.result) addResponseFields(box, event.result);
    if (event.images.length) addAttachment(event, box);
  }

  const initial = find('initial');
  const initialRow = initial.closest('.banana-trace__row');
  const observeStart = Number(initialRow.dataset.observeStart);
  const viewsReady = Number(initialRow.dataset.viewsReady);
  const openingImages = events[0].images;
  const openingGrid = node('div', '', 'banana-opening-views');
  initial.append(openingGrid);
  let openingIndex = 0;
  function selectOpeningImage(index) {
    openingIndex = index;
    selectedCamera = openingImages[index].src;
    for (const [i, link] of [...openingGrid.children].entries()) {
      if (i === index) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  }
  openingImages.forEach((shot, index) => {
    const link = node('a');
    link.href = shot.src;
    link.target = '_blank';
    link.rel = 'noopener';
    link.setAttribute('aria-label', 'Open full-size ' + shot.label + ' in a new tab');
    const image = node('img');
    image.src = shot.src;
    image.width = shot.width;
    image.height = shot.height;
    image.alt = shot.alt;
    link.append(image, node('span', shot.label));
    link.addEventListener('click', () => {
      pause();
      seek(viewsReady, initialRow);
      selectOpeningImage(index);
    });
    openingGrid.append(link);
  });
  accelerated.galleries.push({
    event: {end: viewsReady, images: openingImages},
    media: openingGrid,
    selected: () => openingImages[openingIndex].src,
    show: selectOpeningImage,
  });
  for (const [index, event] of calls.entries()) {
    const start = index ? calls[index - 1].end : preparation.promptLogged;
    const id = index ? 'banana-message-' + (index + 1) : 'banana-opening-observation';
    const box = agentTurn(accelerated, start, event.start, id, event.reasoningTokens);
    agentMessage(box, comments[index], index ? null : 'banana-message-1');
    addRequest(box, event);
    if (event.tool === 'run') {
      const recorded = timings.filter(step => step.start >= event.start && step.end <= event.end);
      const actions = [];
      for (const step of recorded) {
        const previous = actions.at(-1);
        if (previous?.kind === 'camera' && step.kind === 'camera') {
          previous.end = step.end;
          previous.label = 'Take camera images';
        } else {
          actions.push({...step});
        }
      }
      if (event.remeasurement) {
        const {start, end, images} = event.remeasurement;
        const shot = images[0];
        const point = shot.points[0];
        const lower = actions.find(step => step.start === end);
        // The depth computation overlaps camera capture. Show its evidence when available.
        lower.shot = shot;
        lower.point = point;
        lower.label = 'Lower the gripper to the updated grasp point';
        lower.detail = 'The wrist measures ' + point.depthMm + ' mm to the banana surface. The service uses this reading to update the grasp height.';
      }
      addMotionSequence(event, actions);
    }
    addResult(event);
  }
  const originalTools = {
    status: 'Checking the robot interface',
    state: 'Reading robot state',
    frames: 'Taking camera images',
    deproject: 'Measuring a 3D point',
    home: 'Moving to the home pose',
    move_ee: 'Moving to a gripper pose',
    move_delta: 'Moving relative to the current pose',
    gripper: 'Moving the gripper',
  };
  const originalEntry = (at, title, kind, id) => entry(at, title, kind, `banana-original-${id}`, baseline.rows).box;
  const commandPurposes = {
    state: 'Reads the gripper opening, position and orientation.',
    frames: 'Captures the overhead and wrist views at the same instant and requests depth for both.',
    deproject: 'Uses camera depth to locate one image pixel in the robot’s base frame.',
  };
  const captures = new Map(original.calls.filter(call => call.tool === 'frames').map(call => [call.result.capture, call]));
  function describeCommand(call, part) {
    const pos = call.request.position;
    if (pos) {
      part.append(node('p', (call.request.mode === 'linear' ? 'Move in a straight line' : 'Plan an approach') +
        ' to the base coordinates (cm) ' + [pos.x, pos.y, pos.z].map(v => (v * 100).toFixed(1)).join(', ') + '.'));
    } else if (call.request.dpos) {
      part.append(node('p', 'Lift the gripper ' + Math.round(call.request.dpos[2] * 100) + ' cm.'));
    } else if (call.tool === 'gripper') {
      part.append(node('p', call.request.action === 'open' ? 'Open the gripper.' : 'Close the gripper.'));
    } else {
      part.append(node('p', commandPurposes[call.tool] || originalTools[call.tool] + '.'));
    }
  }
  const measurementGroups = [];
  function measurementPanel(group) {
    const first = group[0];
    const {capture, cam} = first.request;
    const camera = cam === 'top' ? 'overhead' : 'wrist';
    const box = originalEntry(first.start, 'Shell loop', 'motion', 'measurements-' + first.id);
    box.append(node('p', group.length + ' separate calls sample ' + camera + ' image ' + capture + '.'));
    const points = group.map(({request}, i) => ({uv:[request.u, request.v], label:String(i + 1)}));
    const frame = depthFrame(captures.get(capture).depthViews[cam], points);
    frame.classList.add('grouped-depth-frame');
    const markers = [...frame.querySelectorAll('.banana-trace__point')];
    box.append(frame);
    const table = node('table', '', 'banana-trace__measurements');
    const head = table.createTHead().insertRow();
    for (const title of ['Point', 'Pixel', 'Depth (mm)', 'Base XYZ (cm)']) {
      const th = node('th', title); th.scope = 'col'; head.append(th);
    }
    const body = table.createTBody();
    group.forEach((call,i) => {
      const row = body.insertRow();
      const button = node('button', String(i+1));
      button.type = 'button';
      button.setAttribute('aria-label', 'Inspect point ' + (i+1));
      button.addEventListener('click', () => {pause(); seek(call.end);});
      row.insertCell().append(button);
      const pixel = row.insertCell();
      note(pixel, 'banana-original-request-' + call.id, 'Measure pixel ' + points[i].uv.join(', '));
      pixel.append(points[i].uv.join(', '));
      const result = row.insertCell();
      note(result, 'banana-original-result-' + call.id, 'Depth result for point ' + (i+1));
      result.append(call.result.error || String(Math.round(call.result.depth_m * 1000)));
      row.insertCell().textContent = call.result.point_base ? Object.values(call.result.point_base).map(n => (100*n).toFixed(1)).join(', ') : 'Unavailable';
    });
    const readout = node('p', '', 'measurement-readout');
    box.append(readout, table);
    let lastText;
    measurementGroups.push(time => {
      const index = Math.max(0, group.findLastIndex(call => call.start <= time));
      const call = group[index];
      const text = 'Point ' + (index+1) + ' of ' + group.length + ' · pixel (' + points[index].uv.join(', ') + ') · ' +
        (time < call.end ? 'Awaiting depth' : call.result.error || Math.round(call.result.depth_m * 1000) + ' mm');
      if (lastText === text) return;
      lastText = text;
      readout.textContent = text;
      markers.forEach((marker,j) => marker.classList.toggle('current-point', j === index));
      [...body.rows].forEach((row,j) => row.classList.toggle('current-point',j === index));
    });
  }
  originalEntry(0, 'Launcher', 'motion', 'startup').append(node('p',
    'In ' + clock(original.promptLogged) + ', the launcher passes the task to the agent as text. The agent then requests camera frames and opens the overhead and wrist color images itself.'));
  const commandById = new Map(original.calls.map(call => [call.id, call]));
  const imageBySrc = new Map(original.calls.flatMap(call => call.images.map(img => [img.src, img])));
  const finalMessage = original.messages.at(-1);
  let previousReturn = original.promptLogged;
  let waitingForCommand;
  originalPhases.push({start:0, end:previousReturn, label:'Launcher', kind:'motion'});

  // A shell can return a process handle before its robot command finishes.
  // Only the matching tool output returns control to the model.
  original.toolSpans.forEach((span, i) => {
    const commands = span.commandIds.map(id => commandById.get(id));
    const call = commands[0];
    const box = agentTurn(baseline, previousReturn, span.start, 'banana-original-turn-' + i, span.reasoningTokens);
    const messageIndex = original.messages.findIndex(m => m.at >= previousReturn && m.at <= span.start);
    if (messageIndex >= 0) agentMessage(box, original.messages[messageIndex], 'banana-original-message-' + (messageIndex + 1));
    const requestId = commands.length === 1 ? 'banana-original-request-' + call.id : null;
    const part = turnPhase(box, span.start, 'Tool call', requestId);
    if (call) {
      part.append(toolTag(call.tool, true));
      if (commands.length > 1) part.append(node('p', 'Run one shell loop over ' + commands.length + ' pixels.'));
      else describeCommand(call, part);
    } else {
      part.append(toolTag(span.tool));
      if (span.tool === 'write_stdin') {
        part.append(node('p', 'Check the running ' + waitingForCommand.tool + ' Python CLI command for completion.'));
      } else {
        part.append(node('span', span.label));
      }
    }
    if (commands.length > 1) {
      measurementPanel(commands);
    } else {
      const reply = originalEntry(span.end, 'Tool reply', 'result', 'execution-' + i);
      reply.querySelector('strong').append(toolTag(span.tool));
      const finished = call || (span.tool === 'write_stdin' ? waitingForCommand : null);
      let result = reply;
      if (finished) {
        if (finished.end > span.end) {
          waitingForCommand = finished;
        } else {
          waitingForCommand = null;
          result = node('div');
          note(result, 'banana-original-result-' + finished.id, 'Robot result for ' + finished.tool);
          reply.append(result);
        }
      }
      addResponseFields(result, span.response);
      if (span.imageSources) {
        addAttachment({id:'view-' + i, end:span.end, images:span.imageSources.map(src => imageBySrc.get(src))}, reply, baseline);
      }
    }
    originalPhases.push(
      {start:previousReturn, end:span.start, label:'Preparing the next tool call', kind:'message'},
      {start:span.start, end:span.end, label:span.label, kind:'motion'}
    );
    previousReturn = span.end;
  });
  const lastTurn = agentTurn(baseline, previousReturn, finalMessage.at, 'banana-original-final-turn', finalMessage.reasoningTokens);
  agentMessage(lastTurn, finalMessage, 'banana-original-message-' + original.messages.length, 'Final answer');
  originalPhases.push(
    {start:previousReturn, end:finalMessage.at, label:'Verifying placement', kind:'message'},
    {start:finalMessage.at, end:original.duration, label:'Finished', kind:'motion'}
  );
  for (const [run, count] of [[baseline, original.toolSpans.length + 1], [accelerated, calls.length]]) {
    run.log.previousElementSibling.querySelector('h4').append(node('small', count + ' agent turns', 'trace-turn-count'));
  }

  function markExecution(run, start, end) {
    const segment = node('span');
    segment.dataset.timing = 'execution';
    segment.style.setProperty('--start', `${start / run.duration * 100}%`);
    segment.style.setProperty('--length', `${(end - start) / run.duration * 100}%`);
    run.track.append(segment);
  }

  // The rail follows control of the session. An asynchronous arm move can continue during a model response.
  for (const phase of originalPhases) {
    if (phase.kind !== 'message') markExecution(baseline, phase.start, phase.end);
  }
  markExecution(accelerated, 0, preparation.promptLogged);
  for (const call of calls) markExecution(accelerated, call.start, call.end);
  markExecution(accelerated, calls.at(-1).end, duration);

  for (const run of runs) {
    run.records = [...run.rows.children];
    for (const row of run.records) {
      const time = row.querySelector('.banana-trace__stamp time');
      const button = node('button', '', 'banana-time-jump');
      button.type = 'button';
      button.setAttribute('aria-label', 'Jump to ' + time.textContent + ' in both recordings');
      time.replaceWith(button);
      button.append(time);
    }
    let pointerStart;
    run.rows.addEventListener('pointerdown', event => {
      pointerStart = {x: event.clientX, y: event.clientY};
    });
    run.rows.addEventListener('click', event => {
      const row = event.target.closest('.banana-trace__row');
      if (!row || (!event.target.closest('.banana-time-jump') && !document.getSelection().isCollapsed)) return;
      if (event.detail && pointerStart && Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 6) return;
      if (event.target.closest('a, button:not(.banana-time-jump), summary, input, .note-count, .note-anchor')) return;
      if (!event.target.closest('.banana-trace__entry, .banana-time-jump')) return;
      pause();
      const step = event.target.closest('[data-step-time]');
      const phase = event.target.closest('[data-turn-time]');
      seek(Number(step?.dataset.stepTime ?? phase?.dataset.turnTime ?? row.dataset.bananaTime), step ? undefined : row);
    });
  }

  function galleryForAnchor(run, target) {
    if (!target) return;
    return run.galleries.find(({media}) => media.closest('[data-note]') === target);
  }

  function renderRun(run, label, immediate, selectedRow) {
    const time = Math.min(elapsedTime, run.duration);
    const inProgress = time < run.duration;
    if (run.finish.hidden !== inProgress) run.finish.hidden = inProgress;
    const status = inProgress ? label : 'Finished';
    const display = `${clock(time)} / ${clock(run.duration)}`;
    run.input.value = time;
    if (run.elapsed.value !== display) run.elapsed.value = display;
    run.track.style.setProperty('--cursor', `${time / run.duration * 100}%`);
    if (run.status.textContent !== status) run.status.textContent = status;
    run.input.setAttribute('aria-valuetext', `${clock(time)} elapsed. ${status}`);
    const index = selectedRow && run.rows.contains(selectedRow) ? run.records.indexOf(selectedRow) : run.records.findLastIndex(row => Number(row.dataset.bananaTime) <= time);
    const row = run.records[index];
    const previous = run.records[index - 1];
    const firstOutput = row.querySelector('[data-turn-time]');
    const incoming = previous && firstOutput && previous.dataset.bananaTime === row.dataset.bananaTime &&
      time < Number(firstOutput.dataset.turnTime) && !selectedRow ? previous : null;
    let focus = row;
    if (run === accelerated && focusedMotion && row.contains(focusedMotion.item)) {
      focus = focusedMotion.item;
    } else if (incoming) {
      // The reply above and the agent reading it meet at this heading.
      focus = row.querySelector('.banana-trace__speaker');
    } else if (firstOutput && row.offsetHeight > run.log.clientHeight * .85) {
      focus = [...row.querySelectorAll('[data-turn-time]')].findLast(part => Number(part.dataset.turnTime) <= time)
        || row.querySelector('.banana-trace__speaker');
    } else {
      focus = row.querySelector('tbody tr.current-point') || row;
    }
    if (run.incoming !== incoming) {
      run.incoming?.classList.remove('trace-incoming');
      incoming?.classList.add('trace-incoming');
      run.incoming = incoming;
    }
    if (row !== run.currentRow) {
      for (const [i, record] of run.records.entries()) {
        record.dataset.progress = i < index ? 'past' : i === index ? 'current' : 'upcoming';
        if (i === index) record.setAttribute('aria-current', 'step');
        else record.removeAttribute('aria-current');
      }
      run.currentRow = row;
    }
    if (!run.manualBrowse && (immediate || run.focusItem !== focus)) positionSessionLog(run, focus, immediate, reducedMotion);
    run.focusItem = focus;
  }

  function render(time, immediate = false, selectedRow) {
    elapsedTime = Math.round(Math.max(0, Math.min(time, baseline.duration)) * 1000) / 1000;
    for (const {at, element} of turnPhases) {
      const arrived = elapsedTime >= at;
      element.classList.toggle('is-pending', !arrived);
    }
    for (const {start, element} of measuredEvidence) {
      const hidden = elapsedTime < start;
      if (element.hidden !== hidden) element.hidden = hidden;
    }
    for (const update of measurementGroups) update(elapsedTime);
    const originalCall = original.calls.find(call => elapsedTime >= call.start && elapsedTime < call.end);
    const call = calls.find(event => elapsedTime >= event.start && elapsedTime < event.end);
    // Keep the reading position on the last recorded action during gaps in this call.
    const cursor = call?.tool === 'run' ? motionSteps.findLast(
      action => action.start >= call.start && action.start <= elapsedTime
    ) : undefined;
    const step = cursor && elapsedTime < cursor.end ? cursor : undefined;
    if (cursor !== focusedMotion) {
      focusedMotion?.item.removeAttribute('aria-current');
      cursor?.item.setAttribute('aria-current', 'step');
      focusedMotion = cursor;
    }
    const phase = originalPhases.find(p => p.start <= elapsedTime && elapsedTime < p.end) || originalPhases.at(-1);
    let originalLabel = phase.label;
    if (originalCall) {
      originalLabel = phase.kind === 'message' ? phase.label + ' while the robot command continues' : originalTools[originalCall.tool];
    }
    baseline.status.dataset.timing = phase.kind === 'message' ? 'model' : 'execution';
    renderRun(baseline, originalLabel, immediate, selectedRow);

    let activity = 'execution';
    let label = 'Agent preparing a response';
    if (elapsedTime >= observeStart && elapsedTime < viewsReady) {
      label = 'Launcher · Reading the overhead and wrist cameras';
    } else if (elapsedTime >= viewsReady && elapsedTime < preparation.promptLogged) {
      label = 'Launcher · Opening views ready for the model';
    } else if (elapsedTime < preparation.promptLogged || elapsedTime >= calls.at(-1).end) {
      const moving = elapsedTime >= preparation.moveStart && elapsedTime < preparation.moveEnd;
      label = elapsedTime >= calls.at(-1).end ? 'Finished' : moving ? 'Launcher · Moving to the observation pose' : 'Launcher';
    } else if (call) {
      label = step?.item.querySelector('.banana-step-label').textContent || 'Executing ' + call.tool;
    } else {
      activity = 'model';
      const index = calls.findIndex(c => elapsedTime < c.start);
      label = index ? 'Agent · ' + comments[index].label : 'Agent reads the views and plans the measurement';
    }
    accelerated.status.dataset.timing = activity;
    renderRun(accelerated, label, immediate, selectedRow);
  }

  function seek(time, selectedRow) {
    selectedCamera = undefined;
    for (const run of runs) run.manualBrowse = false;
    render(time, true, selectedRow);
    for (const run of runs) {
      run.video.preload = 'auto';
      run.video.currentTime = Math.min(elapsedTime, run.duration);
    }
  }

  function pause() {
    wantsPlayback = false;
    stopPlayback();
  }

  function setPlaying(playing) {
    play.dataset.playing = String(playing);
    play.title = playing ? 'Pause both recordings' : 'Play both recordings';
    play.setAttribute('aria-label', play.title);
  }

  function stopPlayback() {
    cancelAnimationFrame(frame);
    frame = 0;
    for (const run of runs) run.video.pause();
    setPlaying(false);
  }

  function startPlayback() {
    wantsPlayback = true;
    if (frame) return;
    hasStarted = true;
    selectedCamera = undefined;
    setPlaying(true);
    const master = baseline.video;
    const follower = accelerated.video;
    let lastUpdate = -Infinity;
    let lastFrame = performance.now();
    const tick = (now) => {
      frame = requestAnimationFrame(tick);
      const seconds = Math.max(0, Math.min(now - lastFrame, 50)) / 1000;
      lastFrame = now;
      for (const run of runs) advanceSessionLog(run, seconds);
      if (master.currentTime === lastUpdate) return;
      lastUpdate = master.currentTime;
      render(master.currentTime, master.currentTime + .1 < elapsedTime);
      if (elapsedTime >= accelerated.duration) {
        if (!follower.paused) {
          follower.pause();
          follower.currentTime = accelerated.duration;
        }
      } else {
        if (Math.abs(follower.currentTime - elapsedTime) > .2) follower.currentTime = elapsedTime;
        if (follower.paused) follower.play().catch(onPlaybackError);
      }
    };
    frame = requestAnimationFrame(tick);
    master.play().catch(onPlaybackError);
    if (elapsedTime < accelerated.duration) follower.play().catch(onPlaybackError);
  }

  function onPlaybackError(error) {
    if (error.name !== 'AbortError') pause();
  }

  play.addEventListener('click', () => {
    if (frame) {
      pause();
      return;
    }
    if (elapsedTime >= baseline.duration) seek(0);
    else {
      for (const run of runs) run.manualBrowse = false;
      render(elapsedTime, true);
    }
    startPlayback();
  });
  trace.addEventListener('click', (event) => {
    if (!event.target.closest('.note-anchor')) return;
    pause();
    const record = event.target.closest('.banana-trace__entry');
    const gallery = runs.flatMap(run => run.galleries).find(({media}) => record?.contains(media));
    selectedCamera = gallery?.selected();
  }, {capture: true});
  for (const run of runs) {
    const browseLog = () => {
      // Let this log stay where the reader puts it while the videos and clocks continue.
      run.follow = null;
      run.manualBrowse = true;
    };
    run.log.addEventListener('wheel', event => {
      if (!event.ctrlKey && event.deltaY) browseLog();
    }, {passive: true});
    run.log.addEventListener('touchmove', browseLog, {passive: true});
    run.log.addEventListener('selectstart', browseLog);
    run.log.addEventListener('keydown', event => {
      if (event.target === run.log && ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) browseLog();
    });
    run.log.addEventListener('pointerdown', event => {
      const right = run.log.getBoundingClientRect().left + run.log.clientLeft + run.log.clientWidth;
      if (event.target === run.log && event.clientX >= right) browseLog();
    });
    new ResizeObserver(() => {
      if (!run.manualBrowse && run.focusItem) positionSessionLog(run, run.focusItem, true, reducedMotion);
    }).observe(run.log);
    run.input.max = run.duration;
    run.input.disabled = false;
    run.input.addEventListener('input', () => {
      pause();
      seek(run.input.valueAsNumber);
    });
    run.input.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      pause();
      seek(Math.max(0, Math.min(run.duration, run.input.valueAsNumber + (event.key === 'ArrowLeft' ? -1 : 1))));
    });
  }
  trace.getReviewState = (anchor) => {
    const run = anchor?.startsWith('banana-original-') ? baseline : accelerated;
    const local = galleryForAnchor(run, document.getElementById(anchor));
    const gallery = local || run.galleries.findLast(({event}) => event.end <= elapsedTime) || run.galleries[0];
    const camera = gallery.event.images.some(shot => shot.src === selectedCamera) ? selectedCamera : gallery.event.images[0].src;
    return {time: elapsedTime, camera, clock: 'recording'};
  };
  trace.restoreReviewState = (state, anchor) => {
    if (!Number.isFinite(state?.time)) return;
    pause();
    const oldRightClock = !state.clock && !anchor.startsWith('banana-original-');
    const time = state.time + (oldRightClock ? preparation.policyStart : 0);
    const target = document.getElementById(anchor);
    const row = target?.closest('.banana-trace__row');
    seek(time, row);
    selectedCamera = state.camera;
    if (anchor.endsWith('-motion')) return;
    const run = anchor.startsWith('banana-original-') ? baseline : accelerated;
    let gallery = galleryForAnchor(run, target);
    // Older notes may name a camera view that wasn't an attachment of this reply.
    if (!gallery && (target?.closest('[data-kind="result"]') || anchor.includes('-request-'))) return;
    if (!gallery) {
      const matches = run.galleries.filter(({event}) => event.images.some(shot => shot.src === state.camera));
      gallery = matches.findLast(({event}) => event.end <= time) || matches[0];
    }
    if (gallery) {
      gallery.show(Math.max(0, gallery.event.images.findIndex(shot => shot.src === state.camera)));
      positionSessionLog(run, run.focusItem, true, reducedMotion);
    }
    if (target?.contains(run.focusItem)) return run.log;
  };
  baseline.video.loop = true;
  play.disabled = false;
  render(0, true);
  function openTurnFragment() {
    const target = document.getElementById(location.hash.slice(1));
    const turn = target?.closest('#banana-trace [data-kind="turn"]');
    if (!turn) return;
    const row = turn.closest('.banana-trace__row');
    const phase = target.closest('[data-turn-time]');
    pause();
    row.closest('.banana-trace__log').scrollIntoView({block:'center'});
    seek(Number(phase?.dataset.turnTime ?? row.dataset.bananaTime), row);
  }
  window.addEventListener('hashchange', openTurnFragment);
  openTurnFragment();
  const surface = play.closest('.trace-versions');
  const topbar = document.querySelector('.topbar');
  const singleColumn = matchMedia('(width < 45rem)');
  let visible = false;

  function centerControl() {
    if (!visible) return;
    const bounds = surface.getBoundingClientRect();
    const top = Math.max(bounds.top, topbar.getBoundingClientRect().bottom);
    const bottom = Math.min(bounds.bottom, window.innerHeight);
    const half = play.offsetHeight / 2 + 2;
    let center = (top + bottom) / 2;
    if (singleColumn.matches) {
      // Over footage the control floats on the image. In a log its heading reserves a place for it.
      const reading = runs.find(run => {
        const section = run.log.parentElement.getBoundingClientRect();
        return section.top <= center && center <= section.bottom;
      });
      const anchors = reading ? [reading.log.previousElementSibling] :
        runs.flatMap(run => [run.video, run.log.previousElementSibling]);
      const centers = anchors.map(anchor => anchor.getBoundingClientRect())
        .map(rect => [Math.max(top, rect.top), Math.min(bottom, rect.bottom)])
        .filter(([start, end]) => end - start >= play.offsetHeight)
        .map(([start, end]) => (start + end) / 2);
      if (centers.length) center = centers.reduce((a, b) => Math.abs(a - center) <= Math.abs(b - center) ? a : b);
    }
    play.style.top = Math.max(half, Math.min(bounds.height - half, center - bounds.top)) + 'px';
  }

  function syncPlayback() {
    if (document.hidden) stopPlayback();
    else if (wantsPlayback && (visible || hasStarted)) startPlayback();
  }
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    centerControl();
    syncPlayback();
  });
  visibility.observe(surface);
  const layout = new ResizeObserver(() => {
    surface.style.setProperty('--replay-nav-height', topbar.offsetHeight + 'px');
    centerControl();
  });
  layout.observe(surface);
  layout.observe(topbar);
  window.addEventListener('scroll', centerControl, {passive: true});
  window.addEventListener('resize', centerControl);
  document.addEventListener('visibilitychange', syncPlayback);
}

function positionSessionLog(run, item, immediate, reducedMotion) {
  const log = run.log;
  const height = log.clientHeight;
  if (!height) return;
  const box = item.getBoundingClientRect();
  const viewportTop = log.getBoundingClientRect().top + log.clientTop;
  const offset = box.top - viewportTop - Math.max(0, (height - box.height) / 2);
  const target = Math.max(0, Math.min(log.scrollTop + offset, log.scrollHeight - height));
  const from = log.scrollTop;
  if (immediate || reducedMotion.matches || Math.abs(target - from) > height / 2 || Math.abs(target - from) < 1) {
    run.follow = null;
    log.scrollTop = target;
  } else {
    run.follow = {from, target, elapsed: 0};
  }
}

function advanceSessionLog(run, seconds) {
  const follow = run.follow;
  if (!follow) return;
  follow.elapsed += seconds;
  const progress = Math.min(1, follow.elapsed / .18);
  run.log.scrollTop = follow.target + (follow.from - follow.target) * (1 - progress) ** 3;
  if (progress === 1) run.follow = null;
}
