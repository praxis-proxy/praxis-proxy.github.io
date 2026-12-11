/* Local-only illustrations for the Grid overview. Controls do not send requests. */
(() => {
  'use strict';

  const root = document.querySelector('[data-grid-walkthrough]');
  if (!root) return;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const announce = (element, message) => {
    if (!element) return;
    if (!Array.isArray(message)) {
      element.textContent = message;
      return;
    }
    const list = document.createElement('ul');
    list.className = 'gn-walkthrough__status-list';
    for (const item of message) {
      const entry = document.createElement('li');
      entry.textContent = item;
      list.append(entry);
    }
    element.replaceChildren(list);
  };

  // Each Gateway accepts local routing state independently of the others.
  const mainPanel = root.querySelector('#gn-panel-site');
  const mainMap = mainPanel.querySelector('[data-main-map]');
  const compactMap = mainPanel.querySelector('[data-main-compact]');
  const mainControls = mainPanel.querySelector('[data-main-controls]');
  const mainSteps = [...mainPanel.querySelectorAll('[data-main-step-item]')];
  const mainStatus = mainPanel.querySelector('[data-main-status]');
  const previous = mainPanel.querySelector('[data-main-previous]');
  const next = mainPanel.querySelector('[data-main-next]');
  const play = mainPanel.querySelector('[data-main-play]');
  const count = mainPanel.querySelector('[data-main-count]');
  const requestLabels = [...mainMap.querySelectorAll('[data-main-request-label]')];
  let mainStep = 0;
  let timer = 0;

  const signalStates = {
    normal: {
      atlas: { queue: 'Queue depth · steady', kv: 'KV cache pressure · low' },
      nova: { queue: 'Queue depth · steady', kv: 'KV cache pressure · low' },
    },
    rising: {
      atlas: { queue: 'Queue depth · rising', kv: 'KV cache pressure · elevated' },
      nova: { queue: 'Queue depth · steady', kv: 'KV cache pressure · low' },
    },
    easing: {
      atlas: { queue: 'Queue depth · easing', kv: 'KV cache pressure · easing' },
      nova: { queue: 'Queue depth · steady', kv: 'KV cache pressure · low' },
    },
    withdrawn: {
      atlas: { queue: 'Queue depth · not routed', kv: 'KV cache pressure · not routed' },
      nova: { queue: 'Queue depth · steady', kv: 'KV cache pressure · low' },
    },
    unavailable: {
      atlas: { queue: 'Queue depth · unavailable', kv: 'KV cache pressure · unavailable' },
      nova: { queue: 'Queue depth · unavailable', kv: 'KV cache pressure · unavailable' },
    },
  };

  const story = [
    {
      label: 'Route to Nova',
      description: 'The client enters through the Hub Gateway. The request crosses the configured authenticated hop to the Nova spoke Gateway and reaches local Nova inference.',
      version: 'v1', selected: 'nova', requestLabel: 'request-nova', atlas: 'Not shared with hub', nova: 'Selected · eligible', signalState: 'normal',
      flows: ['entry-hub', 'route-nova-hop', 'route-nova-inference', 'return-nova-inference', 'return-nova-hop', 'return-hub'],
    },
    {
      label: 'Learn about Atlas',
      description: 'The Atlas operator shares provider state with the Hub operator. Atlas is known but awaits hub configuration, so this request still goes to Nova.',
      version: 'v1', selected: 'nova', requestLabel: 'request-nova', atlas: 'Shared · awaiting hub config', nova: 'Selected · eligible', signalState: 'normal',
      flows: ['entry-hub', 'control-atlas', 'route-nova-hop', 'route-nova-inference', 'return-nova-inference', 'return-nova-hop', 'return-hub'],
    },
    {
      label: 'Accept the Atlas update',
      description: 'The Hub operator publishes updated routing configuration and the Hub Gateway accepts v2. This new request can now select Atlas through its spoke Gateway.',
      version: 'v2', selected: 'atlas', requestLabel: 'request-atlas', atlas: 'Selected · eligible', nova: 'Eligible', signalState: 'normal',
      flows: ['entry-hub', 'publish-config', 'route-atlas-hop', 'route-atlas-inference', 'return-atlas-inference', 'return-atlas-hop', 'return-hub'],
    },
    {
      label: 'Rising pressure',
      description: 'Atlas remains eligible and still has room, but its load signals show more pressure than Nova’s. With both spokes in the same priority group and fresh signals available, the Hub Gateway can send a larger share of new, unbound requests to Nova. This request takes that route.',
      version: 'v2', selected: 'nova', requestLabel: 'request-nova', atlas: 'Eligible · under pressure', nova: 'Selected · eligible', signalState: 'rising',
      flows: ['entry-hub', 'route-nova-hop', 'route-nova-inference', 'return-nova-inference', 'return-nova-hop', 'return-hub'],
    },
    {
      label: 'Pressure eases',
      description: 'Atlas pressure eases and both spokes remain eligible. Configured signals can send more new traffic to Atlas again; this example request selects Atlas. Existing streams keep their original connections.',
      version: 'v2', selected: 'atlas', requestLabel: 'request-atlas', atlas: 'Selected · pressure easing', nova: 'Eligible', signalState: 'easing',
      flows: ['entry-hub', 'route-atlas-hop', 'route-atlas-inference', 'return-atlas-inference', 'return-atlas-hop', 'return-hub'],
    },
    {
      label: 'Withdraw Atlas',
      description: 'The Hub Gateway has accepted v3 without Atlas, so this new request goes to Nova. An already-open Atlas stream can stay on its existing connection while the Atlas backend and that connection remain available.',
      version: 'v3', selected: 'nova', requestLabel: 'request-nova', atlas: 'Withdrawn · excluded from new routes', nova: 'Selected · eligible', signalState: 'withdrawn',
      flows: ['entry-hub', 'publish-config', 'route-nova-hop', 'route-nova-inference', 'return-nova-inference', 'return-nova-hop', 'return-hub'],
    },
    {
      label: 'No eligible destination',
      description: 'Both routes have been withdrawn from the Hub Gateway’s accepted configuration. With no eligible destination for this model, the request stops at the Hub Gateway.',
      version: 'v4', selected: null, requestLabel: null, atlas: 'Unavailable · no eligible route', nova: 'Unavailable · no eligible route', signalState: 'unavailable',
      flows: ['entry-hub', 'reject-hub'],
    },
  ];

  const pauseWalkthrough = () => {
    if (timer) window.clearInterval(timer);
    timer = 0;
    if (play) {
      play.textContent = 'Play walkthrough';
      play.setAttribute('aria-pressed', 'false');
    }
  };

  const setMainStep = index => {
    mainStep = Math.max(0, Math.min(story.length - 1, index));
    const current = story[mainStep];
    mainMap.setAttribute('data-step', String(mainStep));
    mainMap.setAttribute('data-selected-spoke', current.selected || 'none');
    mainMap.setAttribute('data-signal-state', current.signalState);
    compactMap.setAttribute('data-selected-spoke', current.selected || 'none');
    compactMap.querySelector('[data-compact-hub-state]').textContent = 'routing state ' + current.version + ' · accepted';
    compactMap.querySelector('[data-compact-control-state]').hidden = !current.flows.includes('control-atlas');
    compactMap.querySelector('[data-compact-control-config]').hidden = !current.flows.includes('publish-config');
    compactMap.querySelector('[data-compact-reject]').hidden = current.selected !== null;
    compactMap.querySelectorAll('[data-compact-response]').forEach(response => {
      response.hidden = response.getAttribute('data-compact-response') !== current.selected;
    });
    mainMap.querySelectorAll('[data-main-flow]').forEach(path => {
      path.classList.toggle('is-visible', current.flows.includes(path.getAttribute('data-main-flow')));
    });
    mainMap.querySelector('[data-main-reject="hub"]').classList.toggle('is-visible', current.selected === null);
    mainMap.querySelectorAll('[data-main-flow-label]').forEach(label => {
      const kind = label.getAttribute('data-main-flow-label');
      label.classList.toggle('is-visible',
        (kind === 'control' && current.flows.includes('control-atlas')) ||
        (kind === 'config' && current.flows.includes('publish-config')) ||
        (kind === 'secure-atlas' && current.selected === 'atlas') ||
        (kind === 'secure-nova' && current.selected === 'nova') ||
        (kind === 'response-atlas' && current.flows.includes('return-atlas-hop')) ||
        (kind === 'response-nova' && current.flows.includes('return-nova-hop')));
    });
    requestLabels.forEach(label => {
      label.classList.toggle('is-visible', current.requestLabel === label.getAttribute('data-main-request-label'));
    });
    mainMap.querySelector('[data-hub-state]').textContent = 'routing state ' + current.version + ' · accepted';
    mainMap.querySelectorAll('[data-spoke-gateway]').forEach(gateway => {
      gateway.classList.toggle('is-selected', gateway.getAttribute('data-spoke-gateway') === current.selected);
    });
    const signalState = signalStates[current.signalState];
    ['atlas', 'nova'].forEach(name => {
      const endpoint = mainMap.querySelector('[data-endpoint="' + name + '"]');
      const state = current[name];
      endpoint.classList.toggle('is-selected', current.selected === name);
      endpoint.classList.toggle('is-pressure', name === 'atlas' && current.signalState === 'rising');
      endpoint.classList.toggle('is-recovering', name === 'atlas' && current.signalState === 'easing');
      endpoint.classList.toggle('is-withdrawn', state.startsWith('Withdrawn'));
      endpoint.classList.toggle('is-unavailable', state.startsWith('Unavailable'));
      const compactSpoke = compactMap.querySelector('[data-compact-spoke="' + name + '"]');
      compactSpoke.classList.toggle('is-selected', current.selected === name);
      compactSpoke.classList.toggle('is-pressure', name === 'atlas' && current.signalState === 'rising');
      compactSpoke.classList.toggle('is-recovering', name === 'atlas' && current.signalState === 'easing');
      compactSpoke.classList.toggle('is-withdrawn', state.startsWith('Withdrawn'));
      compactSpoke.classList.toggle('is-unavailable', state.startsWith('Unavailable'));
      compactMap.querySelector('[data-compact-route="' + name + '"]').hidden = current.selected !== name;
      compactMap.querySelector('[data-compact-inference="' + name + '"]').hidden = current.selected !== name;
      mainMap.querySelector('[data-endpoint-status="' + name + '"]').textContent = state;
      compactMap.querySelector('[data-compact-status="' + name + '"]').textContent = state;
      const queue = mainMap.querySelector('[data-main-signal="' + name + '-queue"]');
      const kv = mainMap.querySelector('[data-main-signal="' + name + '-kv"]');
      queue.textContent = signalState[name].queue;
      kv.textContent = signalState[name].kv;
      compactMap.querySelector('[data-compact-signal="' + name + '-queue"]').textContent = signalState[name].queue;
      compactMap.querySelector('[data-compact-signal="' + name + '-kv"]').textContent = signalState[name].kv;
      queue.setAttribute('data-signal-level', current.signalState);
      kv.setAttribute('data-signal-level', current.signalState);
      compactMap.querySelector('[data-compact-signal="' + name + '-queue"]').setAttribute('data-signal-level', current.signalState);
      compactMap.querySelector('[data-compact-signal="' + name + '-kv"]').setAttribute('data-signal-level', current.signalState);
    });
    mainSteps.forEach((item, step) => {
      if (step === mainStep) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    previous.disabled = mainStep === 0;
    next.disabled = mainStep === story.length - 1;
    count.textContent = 'Step ' + (mainStep + 1) + ' of ' + story.length;
    announce(mainStatus, current.description);
  };

  previous.addEventListener('click', () => { pauseWalkthrough(); setMainStep(mainStep - 1); });
  next.addEventListener('click', () => { pauseWalkthrough(); setMainStep(mainStep + 1); });
  mainPanel.querySelector('[data-main-reset]').addEventListener('click', () => {
    pauseWalkthrough();
    setMainStep(0);
  });
  play.addEventListener('click', () => {
    if (reduced.matches) return;
    if (timer) {
      pauseWalkthrough();
      return;
    }
    if (mainStep === story.length - 1) setMainStep(0);
    play.textContent = 'Pause walkthrough';
    play.setAttribute('aria-pressed', 'true');
    timer = window.setInterval(() => {
      if (root.classList.contains('is-offscreen') || document.hidden) return;
      if (mainStep >= story.length - 1) {
        pauseWalkthrough();
        return;
      }
      setMainStep(mainStep + 1);
    }, 2600);
  });
  const setPlayAvailability = () => {
    play.disabled = reduced.matches;
    play.title = reduced.matches ? 'Automatic progression is disabled by your reduced-motion preference; use Next step.' : '';
    if (reduced.matches) pauseWalkthrough();
  };
  setPlayAvailability();
  if (typeof reduced.addEventListener === 'function') reduced.addEventListener('change', setPlayAvailability);
  mainControls.hidden = false;
  setMainStep(0);

  // Regional preference and hard exclusion are distinct policy outcomes.
  const regionMap = root.querySelector('[data-region-map]');
  const regionControls = root.querySelector('[data-region-controls]');
  const regionStatus = root.querySelector('#gn-panel-region .gn-announcer');
  const regionChoices = [...regionControls.querySelectorAll('[data-region-choice]')];
  const regionScenarios = {
    preferred: {
      entry: 'east', destination: 'east', dns: 'east',
      paths: ['dns-query', 'dns-east', 'request-east', 'route-east'],
      mobileRoute: 'Gateway US-East → local inference',
      gateways: { east: 'Entry selected', central: 'Available', west: 'Available' },
      inference: { east: 'Selected', central: 'Eligible', west: 'Eligible' },
      announcement: 'Global DNS selects the US-East gateway. The request enters there, and Grid selects US-East inference.',
    },
    fallback: {
      entry: 'east', destination: 'central', dns: 'east',
      unavailableInference: ['east'],
      paths: ['dns-query', 'dns-east', 'request-east', 'route-fallback-hop', 'route-fallback'],
      mobileRoute: 'Gateway US-East → Gateway US-Central → inference',
      gateways: { east: 'Entry selected', central: 'Destination Gateway', west: 'Available' },
      inference: { east: 'Unavailable', central: 'Selected', west: 'Eligible' },
      announcement: 'US-East inference is unavailable. Gateway US-East forwards to Gateway US-Central, where inference runs because policy permits the fallback.',
    },
    gateway: {
      entry: 'central', destination: 'central', dns: 'central', unavailableGateway: 'east',
      paths: ['dns-query', 'dns-central', 'request-central', 'route-central'],
      mobileRoute: 'Gateway US-Central → local inference',
      gateways: { east: 'Unavailable', central: 'Entry selected', west: 'Available' },
      inference: { east: 'Eligible', central: 'Selected', west: 'Eligible' },
      announcement: 'The US-East gateway is unavailable. Global DNS directs the client to Gateway US-Central, which sends inference there.',
    },
    forbidden: {
      entry: 'east', destination: null, dns: 'east', unavailableInference: ['east', 'central'], prohibitedInference: 'west',
      paths: ['dns-query', 'dns-east', 'request-east'], rejectAt: 'east',
      mobileRoute: 'Rejected at Gateway US-East · no permitted inference route',
      gateways: { east: 'Entry selected', central: 'Available', west: 'Available' },
      inference: { east: 'Unavailable', central: 'Unavailable', west: 'Blocked by policy' },
      announcement: 'The request reaches Gateway US-East. US-East and US-Central inference are unavailable; US-West is blocked by policy, so the gateway rejects the request.',
    },
  };
  const setRegion = state => {
    const scenario = regionScenarios[state];
    if (!scenario) return;
    regionMap.setAttribute('data-region-state', state);
    regionChoices.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.regionChoice === state)));
    regionMap.querySelectorAll('[data-region-path]').forEach(path => {
      path.classList.toggle('is-visible', scenario.paths.includes(path.getAttribute('data-region-path')));
    });
    regionMap.querySelector('[data-region-hop-label]').classList.toggle('is-visible', state === 'fallback');
    regionMap.querySelectorAll('[data-region-reject-mark]').forEach(mark => {
      mark.classList.toggle('is-visible', mark.getAttribute('data-region-reject-mark') === scenario.rejectAt);
    });
    regionMap.querySelectorAll('[data-region-gateway]').forEach(gateway => {
      const name = gateway.getAttribute('data-region-gateway');
      gateway.classList.toggle('is-entry', name === scenario.entry);
      gateway.classList.toggle('is-unavailable', name === scenario.unavailableGateway);
      const status = gateway.querySelector('[data-region-gateway-state]');
      if (status) status.textContent = scenario.gateways[name];
    });
    regionMap.querySelectorAll('[data-region-inference]').forEach(endpoint => {
      const name = endpoint.getAttribute('data-region-inference');
      const unavailable = (scenario.unavailableInference || []).includes(name);
      const prohibited = name === scenario.prohibitedInference;
      endpoint.classList.toggle('is-selected', name === scenario.destination);
      endpoint.classList.toggle('is-unavailable', unavailable);
      endpoint.classList.toggle('is-prohibited', prohibited);
      const status = endpoint.querySelector('[data-region-inference-state]');
      if (status) status.textContent = scenario.inference[name];
    });
    regionMap.querySelectorAll('[data-region-site-card]').forEach(site => {
      const name = site.getAttribute('data-region-site-card');
      site.classList.toggle('has-entry', name === scenario.entry);
      site.classList.toggle('has-destination', name === scenario.destination);
      site.classList.toggle('is-policy-blocked', name === scenario.prohibitedInference);
    });
    const regionLabels = { east: 'US-East', central: 'US-Central', west: 'US-West' };
    regionMap.querySelector('[data-region-dns-target]').textContent = 'Gateway · ' + regionLabels[scenario.dns];
    regionMap.querySelector('[data-region-request-entry]').textContent = 'Gateway · ' + regionLabels[scenario.entry];
    regionMap.querySelector('[data-region-mobile-route]').textContent = scenario.mobileRoute;
    announce(regionStatus, scenario.announcement);
  };
  regionChoices.forEach(button => button.addEventListener('click', () => setRegion(button.dataset.regionChoice)));
  regionControls.hidden = false;
  setRegion('preferred');

  // Optional signal input changes sharing while destinations remain eligible.
  const signalMap = root.querySelector('[data-signal-map]');
  const signalControls = root.querySelector('[data-signal-controls]');
  const signalStatus = root.querySelector('[data-signal-status]');
  const signalChoices = [...signalControls.querySelectorAll('[data-signal-choice]')];
  const signalMessages = {
    balanced: {
      west: 'Eligible',
      east: 'Eligible',
      ratio: 'West 50% · East 50%',
      announcement: 'Both sites remain eligible. This illustration shows a 50/50 share of new requests under similar configured signals.',
    },
    pressure: {
      west: 'Rising pressure · eligible',
      east: 'More room · eligible',
      ratio: 'West 30% · East 70%',
      announcement: 'Both sites remain eligible. Rising queue depth or KV-cache pressure at West shifts this illustrative share of new requests to 30/70 toward East; existing streams stay on their selected paths.',
    },
    unavailable: {
      west: 'Unavailable · excluded',
      east: 'Selected · eligible',
      ratio: 'West 0% · East 100%',
      announcement: 'Site West is unavailable and drops out of eligible destinations. New requests use permitted Site East; this is an availability change, not a pressure shift.',
    },
  };
  const setSignal = state => {
    const previous = signalMap.getAttribute('data-signal-state');
    const current = signalMessages[state];
    signalMap.setAttribute('data-signal-state', state);
    signalMap.querySelector('[data-signal-ratio]').textContent = current.ratio;
    signalChoices.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.signalChoice === state)));
    signalMap.querySelectorAll('[data-signal-site]').forEach(site => {
      const name = site.getAttribute('data-signal-site');
      site.classList.toggle('is-unavailable', state === 'unavailable' && name === 'west');
      site.classList.toggle('is-active', state === 'unavailable' && name === 'east');
      site.querySelector('[data-signal-site-status]').textContent = current[name];
    });
    const announcement = state === 'balanced' && previous === 'pressure' ?
      'Pressure has eased. Both sites remain eligible; more new requests return to West at the illustrative baseline share. Existing streams stay on their selected paths.' :
      state === 'balanced' && previous === 'unavailable' ?
        'Site West is available again. Both sites are eligible and new requests return to the illustrative baseline share; existing streams stay on their selected paths.' :
        current.announcement;
    announce(signalStatus, announcement);
  };
  signalChoices.forEach(button => button.addEventListener('click', () => setSignal(button.dataset.signalChoice)));
  signalControls.hidden = false;
  setSignal('balanced');

  // Priority decides the active group; configured weights apply only within it.
  const burstMap = root.querySelector('[data-burst-map]');
  const burstControls = root.querySelector('[data-burst-controls]');
  const burstStatus = root.querySelector('#gn-panel-burst .gn-announcer');
  const capacities = [...burstControls.querySelectorAll('[data-capacity]')];
  const setBurst = () => {
    const available = Object.fromEntries(capacities.map(input => [input.dataset.capacity, input.checked]));
    const active = ['local', 'remote', 'external'].find(name => available[name]) || 'none';
    burstMap.setAttribute('data-burst-state', active);
    burstMap.querySelectorAll('[data-burst-route], [data-burst-return]').forEach(path => {
      path.classList.toggle('is-active',
        path.getAttribute('data-burst-route') === active || path.getAttribute('data-burst-return') === active);
    });
    root.querySelectorAll('#gn-panel-burst [data-burst-tier]').forEach(tier => {
      const name = tier.getAttribute('data-burst-tier');
      tier.classList.toggle('is-selected', name === active);
      tier.classList.toggle('is-unavailable', !available[name]);
      const status = tier.querySelector('[data-burst-status]');
      status.textContent = !available[name] ? 'Unavailable' :
        name === 'external' ? (name === active ? 'Experimental · selected' : 'Experimental · waiting') :
          (name === active ? 'Available · selected' : 'Available · waiting');
    });
    const messages = {
      local: 'Preferred local capacity is eligible, so new requests use it first. Permitted remote and external tiers wait.',
      remote: 'Preferred local capacity is unavailable. Permitted remote capacity is the next eligible group; external capacity still waits.',
      external: 'Local and permitted remote capacity are unavailable. The approved external tier is selected in this Experimental overflow example.',
      none: 'No destination tier is available. The new request has no eligible route.',
    };
    announce(burstStatus, messages[active]);
  };
  capacities.forEach(input => input.addEventListener('change', setBurst));
  burstControls.hidden = false;
  setBurst();

  // Site trust, destination policy, transport verification, and provider secrets stay separate.
  const securityMap = root.querySelector('[data-security-map]');
  const securityControls = root.querySelector('[data-security-controls]');
  const securityStatus = root.querySelector('[data-security-status]');
  const securityMobileFlow = root.querySelector('[data-security-mobile-flow]');
  const trustInputs = [...securityControls.querySelectorAll('[name="gn-trust"]')];
  const accessInputs = [...securityControls.querySelectorAll('[name="gn-access"]')];
  const externalInput = securityControls.querySelector('[data-security-external]');
  const setSecurity = () => {
    const trust = trustInputs.find(input => input.checked).value;
    const access = accessInputs.find(input => input.checked).value;
    const external = externalInput.checked;
    securityMap.dataset.trust = trust;
    securityMap.dataset.access = access;
    securityMap.dataset.external = external ? 'on' : 'off';
    securityMap.querySelector('[data-security-copy="trust"]').textContent = trust === 'trusted' ? 'Trusted site' : 'Rejected · untrusted';
    securityMap.querySelector('[data-security-copy="access"]').textContent = access === 'permitted' ? 'Destination permitted' : 'Destination blocked';
    securityMobileFlow.hidden = !external;
    const remoteState = trust === 'untrusted' ?
      'Configured peer trust rejects the remote site identity and state before routing.' :
      access === 'blocked' ?
        'The remote site is trusted, but destination policy excludes its inference endpoint.' :
        'Configured trust accepts the remote site state. When configured, mTLS verifies the Gateway peers on the inter-site hop.';
    if (external) {
      announce(securityStatus, remoteState + ' Separately, Gateway A reads the selected provider credential from its local Secret source and adds it only to that approved outbound request; it is not a client credential.');
    } else {
      announce(securityStatus, remoteState);
    }
  };
  [...trustInputs, ...accessInputs, externalInput].forEach(input => input.addEventListener('change', setSecurity));
  securityControls.hidden = false;
  setSecurity();

  // Sample token spending is local presentation state; no endpoint is contacted.
  const quotaMap = root.querySelector('[data-quota-map]');
  const quotaControls = root.querySelector('[data-quota-controls]');
  const quotaStatus = root.querySelector('[data-quota-status]');
  const totalTokens = 300;
  const balances = { alice: totalTokens, bob: totalTokens };
  const quotaUser = quotaControls.querySelector('[data-quota-user]');
  const userNames = { alice: 'Alice', bob: 'Bob' };
  let lastQuotaResult = null;
  const quotaFlows = [...quotaMap.querySelectorAll('[data-quota-flow]')];
  const quotaRejects = [...quotaMap.querySelectorAll('[data-quota-reject]')];
  const quotaResults = [...quotaMap.querySelectorAll('[data-quota-result]')];
  const compactQuotaBalance = root.querySelector('[data-quota-compact-remaining]');
  const compactQuotaResult = root.querySelector('[data-quota-compact-result]');
  const formatTokens = value => value + (value === 1 ? ' token' : ' tokens');

  const renderQuota = () => {
    const state = lastQuotaResult ? lastQuotaResult.kind : 'idle';
    quotaMap.dataset.quotaState = state;
    quotaMap.dataset.quotaExhausted = String(state === 'rejected');
    const user = quotaUser.value;
    const remainingTokens = balances[user];
    const balance = formatTokens(remainingTokens);
    root.querySelectorAll('[data-quota-user-label]').forEach(label => {
      label.textContent = userNames[user] + '’s token budget';
    });
    quotaMap.querySelectorAll('[data-quota-client]').forEach(label => {
      label.textContent = userNames[user];
    });
    root.querySelectorAll('[data-quota-balance]').forEach(label => {
      label.textContent = formatTokens(balances[label.dataset.quotaBalance]);
    });
    quotaMap.querySelector('[data-quota-remaining]').textContent = balance;
    compactQuotaBalance.textContent = balance;

    quotaFlows.forEach(path => {
      const flow = path.getAttribute('data-quota-flow');
      const gateway = flow.endsWith('-a') ? 'a' : flow.endsWith('-b') ? 'b' : null;
      const admitted = lastQuotaResult && lastQuotaResult.kind === 'admitted' && gateway === lastQuotaResult.gateway;
      const rejected = lastQuotaResult && lastQuotaResult.kind === 'rejected' && gateway === lastQuotaResult.gateway;
      const show = Boolean((admitted && (flow === 'request-' + gateway || flow === 'route-' + gateway || flow === 'return-' + gateway)) ||
        (rejected && flow === 'request-' + gateway));
      path.classList.toggle('is-visible', show);
    });
    quotaRejects.forEach(marker => {
      marker.classList.toggle('is-visible', state === 'rejected' && marker.dataset.quotaReject === lastQuotaResult.gateway);
    });

    if (!lastQuotaResult) {
      quotaResults.forEach(element => { element.textContent = 'No request yet'; });
      compactQuotaResult.textContent = 'No request yet';
      announce(quotaStatus, userNames[user] + ' has ' + balance + ' available at either gateway.');
      return;
    }

    const { kind, gateway, cost } = lastQuotaResult;
    const gatewayName = gateway === 'a' ? 'Gateway A' : 'Gateway B';
    if (kind === 'rejected') {
      quotaResults.forEach(element => { element.textContent = 'Rejected · ' + cost + ' tokens'; });
      compactQuotaResult.textContent = 'Rejected · ' + cost + ' tokens';
      announce(quotaStatus, userNames[user] + ' has ' + balance + ' left. This request needs ' + cost + ' tokens, so it stopped at ' + gatewayName + '. No request was sent to inference.');
    } else {
      quotaResults.forEach(element => { element.textContent = 'Admitted · ' + cost + ' tokens'; });
      compactQuotaResult.textContent = 'Admitted · ' + cost + ' tokens';
      announce(quotaStatus, userNames[user] + ' has ' + balance + ' left. ' + gatewayName + ' admitted a ' + cost + '-token request and sent it to its selected inference destination.');
    }
  };

  quotaControls.querySelectorAll('[data-quota-send]').forEach(button => button.addEventListener('click', () => {
    const gateway = button.dataset.quotaSend;
    const cost = Number(button.dataset.quotaCost);
    const user = quotaUser.value;
    if (balances[user] >= cost) {
      balances[user] -= cost;
      lastQuotaResult = { kind: 'admitted', gateway, cost };
    } else {
      lastQuotaResult = { kind: 'rejected', gateway, cost };
    }
    renderQuota();
  }));
  quotaUser.addEventListener('change', () => {
    lastQuotaResult = null;
    renderQuota();
  });
  quotaControls.querySelector('[data-quota-reset]').addEventListener('click', () => {
    balances.alice = totalTokens;
    balances.bob = totalTokens;
    lastQuotaResult = null;
    renderQuota();
    announce(quotaStatus, 'Alice and Bob each have 300 tokens again.');
  });
  quotaControls.hidden = false;
  renderQuota();

  root.querySelectorAll('.gn-diagram-scroll').forEach(region => {
    region.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      const max = region.scrollWidth - region.clientWidth;
      if (max <= 0) return;
      event.preventDefault();
      const distance = Math.max(96, Math.round(region.clientWidth * 0.65));
      const left = event.key === 'Home' ? 0 : event.key === 'End' ? max :
        Math.max(0, Math.min(max, region.scrollLeft + (event.key === 'ArrowRight' ? distance : -distance)));
      region.scrollTo({ left, behavior: reduced.matches ? 'auto' : 'smooth' });
    });
  });
  // The live status explains each tier change; retain the static result labels only as a no-JavaScript fallback.
  root.classList.add('has-grid-interactions');
})();
