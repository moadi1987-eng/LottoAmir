(function installPanels(runtime) {
  'use strict';
  const storeKey = 'lottoUiPanelsV1';
  const limit = 256;
  const panels = new WeakMap();

  function readPreferences() {
    try {
      const values = JSON.parse(runtime.localStorage.getItem(storeKey));
      return new Map(Object.entries(values).slice(-limit).filter(([key, value]) =>
        key.length <= 300 && (typeof value === 'boolean' || typeof value === 'string' && value.length <= 120)));
    } catch (_) { return new Map(); }
  }
  const preferences = readPreferences();
  function read(key) { return preferences.get(key); }
  function remember(key, value) {
    if (preferences.get(key) === value || key.length > 300) return;
    preferences.delete(key);
    preferences.set(key, value);
    if (preferences.size > limit) preferences.delete(preferences.keys().next().value);
    try {
      // The shell, analyzer and editor are separate documents sharing this one preference key.
      const merged = readPreferences();
      merged.delete(key);
      merged.set(key, value);
      runtime.localStorage.setItem(storeKey, JSON.stringify(Object.fromEntries([...merged].slice(-limit))));
    } catch (_) { /* Quota or blocked storage: retain this document's in-memory choices. */ }
  }

  function attach(element, key, heading, group = key.split(':')[0]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'lotto-panel-toggle';
    button.dataset.panelKey = key;
    button.append(...heading.childNodes);
    heading.classList.add('lotto-panel-heading');
    heading.append(button);
    element.dataset.panelGroup = group;
    function display(expanded) {
      element.classList.toggle('lotto-panel-closed', !expanded);
      button.setAttribute('aria-expanded', String(expanded));
    }
    function set(expanded) {
      display(expanded);
      remember(key, expanded);
    }
    display(read(key) !== false);
    panels.set(element, set);
    button.addEventListener('click', () => set(button.getAttribute('aria-expanded') !== 'true'));
    return button;
  }

  function details(element, key) {
    element.dataset.panelKey = key;
    if (read(key) === true) element.open = true;
    // Keep native keyboard/summary behavior. Attribute observation runs before the next
    // task, unlike the deferred toggle event (which can arrive after a redraw).
    new MutationObserver(() => remember(key, element.open))
      .observe(element, { attributes: true, attributeFilter: ['open'] });
  }

  function open(element) {
    for (let item = element; item; item = item.parentElement) {
      if (panels.has(item)) panels.get(item)(true);
      if (item.tagName === 'DETAILS') item.open = true;
    }
  }
  function setAll(group, expanded) {
    for (const item of document.querySelectorAll('[data-panel-group]')) {
      if (item.dataset.panelGroup === group) panels.get(item)?.(expanded);
    }
  }
  function actions(group, label) {
    const bar = document.createElement('div');
    bar.dataset.panelActions = group;
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', label);
    for (const [name, text] of [['expand', 'פתח הכול'], ['collapse', 'מזער הכול']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = text;
      button.dataset.panelAction = name;
      button.addEventListener('click', () => setAll(group, name === 'expand'));
      bar.append(button);
    }
    return bar;
  }
  runtime.LottoPanels = { attach, details, open, setAll, actions, read, remember };
}(window));
