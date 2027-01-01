import {
  clean,
  manual,
  draw,
  formats,
  validate,
  trade,
  capacity,
  message,
  repeats,
  pad,
} from './draw.mjs';
import { bar, board, heading, historyView, rosterView, btn, tool, esc, icon } from './ui.mjs';

const $ = (selector) => document.querySelector(selector);
const modal = $('dialog');
import { api } from './access.mjs';
const illustration = '/assets/mic.svg';
function session(title, format) {
  return { title, format, roster: [], motion: '', round: null, history: [] };
}
export function mount(info) {
  let { data, version, published } = info;
  let dirty = false,
    busy = false,
    change = 0;
  let s = data.sessions[data.active],
    view = s.round ? 'draw' : 'roster',
    draft = null,
    project = false,
    noticeId;
  let pending = '',
    role = 'speaker';
  function persist() {
    dirty = true;
    change++;
  }
  function controls() {
    return `<div class="management"><span id="saveStatus">${dirty || draft || pending ? 'Unsaved changes' : 'Draft saved'}</span><a href="/" target="_blank" rel="noopener">Viewer ${icon('external')}</a>${btn('save', 'Save draft', '', 'line', busy ? 'disabled' : '')}${s.round ? btn('publish', 'Publish draw', 'share', 'primary', busy ? 'disabled' : '') : ''}${published ? btn('hide', 'Unpublish', '', 'line', busy ? 'disabled' : '') : ''}${btn('logout', 'Sign out', '', 'quiet')}</div><div class="stateText">${published ? 'Public board: ' + esc(published) + '. It stays visible until you publish again or unpublish.' : 'Nothing is public yet. Saving a draft keeps it private.'}</div>`;
  }
  async function push(action) {
    if (busy) return;
    if (draft || pending.trim()) throw Error('Apply the roster changes or discard them first.');
    busy = true;
    const edited = change;
    $('#saveStatus').textContent = 'Saving…';
    try {
      const result = await api('save', {
        action,
        version,
        data: action === 'hide' ? undefined : data,
      });
      published = result.published;
      version = result.version;
      if (edited === change && action !== 'hide') dirty = false;
      render();
      notify(
        action === 'hide'
          ? 'Viewer board cleared'
          : action === 'publish'
            ? 'Published to viewers'
            : 'Private draft saved',
      );
    } catch (e) {
      render();
      ask('Could not save', `<p>${esc(e.message)}</p><p>Your changes have not been published.</p>`);
    } finally {
      busy = false;
      render();
    }
  }
  function notify(text) {
    clearTimeout(noticeId);
    $('#notice').textContent = text;
    noticeId = setTimeout(() => ($('#notice').textContent = ''), 3200);
  }
  function render() {
    document.body.classList.toggle('project', project);
    $('header').innerHTML = project
      ? `<div class="wrap bar"><b>${esc(s.title)} · SMVIT DebSoc</b>${btn('exit', 'Exit presentation', 'x', 'outline')}</div>`
      : bar(view);
    $('main').innerHTML =
      (project ? '' : controls()) +
      (project ? '' : heading(s, view)) +
      (view === 'draw'
        ? board(s, illustration, project)
        : view === 'history'
          ? historyView(s)
          : rosterView(draft || s.roster, s.format, !!draft, s.round));
    if (view === 'roster') {
      $('#names').value = pending;
      $('#role').value = role;
    }
    $('footer').innerHTML =
      `<div class="wrap foot"><span>Private workspace · 4-hour access</span><a href="https://www.smvitdebsoc.com/session" target="_blank" rel="noopener">Motion engine ${icon('external')}</a><a href="https://www.smvitdebsoc.com/debate-timer" target="_blank" rel="noopener">Debate timer ${icon('external')}</a></div>`;
  }
  function navigate(tab) {
    view = tab;
    render();
    window.scrollTo(0, 0);
  }
  function commit(tab = 'draw') {
    persist();
    navigate(tab);
  }
  function fail(e) {
    const alert = modal.open ? modal.querySelector('[role=alert]') : $('#error');
    if (alert) alert.textContent = e.message;
    else notify(e.message);
  }
  function ask(title, body, ok, onSubmit) {
    modal.innerHTML = `<form><div class="modal-head"><h2 id="modal-title">${esc(title)}</h2>${tool('close', 'Close', 'x')}</div>${body}<div role="alert"></div>${ok ? `<div class="end">${btn('close', 'Cancel', '', 'quiet')}<button type="submit" data-act="confirm" class="primary">${esc(ok)}</button></div>` : ''}</form>`;
    const form = modal.querySelector('form');
    const confirm = form.querySelector('[data-act=confirm]');
    modal.oncancel = (e) => {
      if (confirm?.disabled) e.preventDefault();
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!confirm || confirm.disabled) return;
      const buttons = form.querySelectorAll('button:enabled');
      buttons.forEach((button) => (button.disabled = true));
      try {
        await onSubmit();
        // A failed save can replace this form with its own error dialog.
        if (form.isConnected) modal.close();
      } catch (err) {
        fail(err);
      } finally {
        buttons.forEach((button) => (button.disabled = false));
      }
    };
    if (!modal.open) modal.showModal();
  }
  function changeSession(index) {
    data.active = index;
    s = data.sessions[index];
    draft = null;
    pending = '';
    role = 'speaker';
    commit(s.round ? 'draw' : 'roster');
  }
  function setSession(fresh) {
    ask(
      fresh ? 'New session' : 'Edit session',
      `<label>Session name<input required id="title" maxlength="45" value="${fresh ? '' : esc(s.title)}" placeholder="Friday practice"></label><label>Debate format<select id="format">${Object.entries(
        formats,
      )
        .map(
          ([id, f]) =>
            `<option value="${id}" ${!fresh && id === s.format ? 'selected' : ''}>${f.title} (${id})</option>`,
        )
        .join(
          '',
        )}</select></label><p>${fresh ? 'Starts with an empty roster. Your current session stays in Saved sessions.' : 'Changing format replaces the current draw. Completed rounds stay in history.'}</p>`,
      fresh ? 'Create session' : 'Save changes',
      () => {
        const name = clean($('#title').value),
          format = $('#format').value;
        if (!name) throw Error('Enter a session name.');
        if (fresh) {
          data.sessions.push(session(name, format));
          changeSession(data.sessions.length - 1);
          return;
        }
        if (s.format !== format) {
          s.format = format;
          s.round = capacity(s.roster, format).rooms ? manual(s.roster, format) : null;
        }
        s.title = name;
        commit(s.round ? view : 'roster');
      },
    );
  }
  function sessions() {
    ask(
      'Saved sessions',
      `<p>Save your draft to keep these sessions on the server. Each session has its own roster and pairing history.</p>${data.sessions.map((item, i) => `<div class="saved">${btn('open', `${esc(item.title)} · ${item.format} <small>${item.history.length} completed · ${item.roster.length} on roster</small>`, '', 'quiet', `data-index="${i}"`)}${tool('delete', 'Delete ' + item.title, 'x', `data-index="${i}"`)}</div>`).join('')}${btn('new', 'New session', 'plus', 'primary')}`,
    );
  }
  function share(round, number, motion) {
    ask(
      'Share draw',
      `<p>Ready to paste into your spar group. Names and the motion are included.</p><textarea id="message" aria-label="Draw message" rows="12" readonly>${esc(message(s.title, number, round, motion))}</textarea><div class="end">${btn('print', 'Print / PDF', 'print', 'line')}${btn('copy', 'Copy text', 'copy', 'primary')}</div>`,
    );
  }
  function switchSeat(name) {
    const role = s.roster.find((p) => p.name === name).role;
    const list = s.roster.filter((p) => p.present && p.role === role && p.name !== name);
    if (!list.length) {
      notify('No other ' + role + ' to swap with.');
      return;
    }
    ask(
      'Swap seats',
      `<label>Swap ${esc(name)} with<select id="other">${list
        .map((p) => {
          const i = s.round.rooms.findIndex(
            (r) => r.chair === p.name || r.teams.flat().includes(p.name),
          );
          return `<option value="${esc(p.name)}">${esc(p.name)} · ${i === -1 ? 'Resting' : esc(s.round.rooms[i].label || 'Room ' + pad(i + 1))}</option>`;
        })
        .join('')}</select></label><p>Only these two assignments will change.</p>`,
      'Swap seats',
      () => {
        s.round = trade(s.round, s.roster, name, $('#other').value);
        persist();
        render();
        notify('Seats swapped');
      },
    );
  }
  function addNames() {
    const entries = pending
      .split(/[,\n;]/)
      .map(clean)
      .filter(Boolean);
    if (!entries.length) throw Error('Enter at least one name.');
    const list = [
      ...(draft ?? structuredClone(s.roster)),
      ...entries.map((name) => ({ name, role, present: true })),
    ];
    validate(list);
    draft = list;
    pending = '';
    render();
    $('#names').focus();
  }
  function updateRoster(index, changes) {
    draft ??= structuredClone(s.roster);
    if (changes) Object.assign(draft[index], changes);
    else draft.splice(index, 1);
    render();
  }
  function saveRoster(generate) {
    if (pending.trim()) throw Error('Click Add to include the typed names, or clear the field.');
    if (!draft && s.round) {
      navigate('draw');
      return;
    }
    const save = () => {
      const list = draft || s.roster;
      const next = generate ? manual(list, s.format) : null;
      s.roster = list;
      draft = null;
      s.round = next;
      commit(generate ? 'draw' : 'roster');
    };
    if (s.round)
      ask(
        'Replace current draw?',
        `<p>Saving this roster ${generate ? 'generates new pairings' : 'clears the current draw'}. Completed rounds are unchanged.</p>`,
        'Save roster',
        save,
      );
    else save();
  }
  function finish() {
    ask(
      'Finish round ' + pad(s.history.length + 1) + '?',
      `<p>Record this draw in the draft history. The next round keeps the same seats and clears the motion. Swap seats manually or select Auto-pair for a rotation. Save the draft afterwards.</p>`,
      'Start next round',
      () => {
        const history = [...s.history, { ...s.round, motion: s.motion, time: Date.now() }];
        s.round = structuredClone(s.round);
        s.history = history;
        s.motion = '';
        commit();
        notify('Round recorded in your draft.');
      },
    );
  }
  async function logout() {
    await api('logout', {});
    dirty = false;
    pending = '';
    draft = null;
    location.replace('/admin');
  }
  const actions = {
    save: () => push('draft'),
    publish: () =>
      ask(
        'Publish this draw?',
        `<p>This replaces the viewer board with <b>${esc(s.title)}</b>, round ${s.history.length + 1}. The motion, assigned names, room labels and resting names will be visible to anyone with the viewer link. Absent people and history stay private.</p>`,
        'Publish',
        () => push('publish'),
      ),
    hide: () =>
      ask(
        'Clear the viewer board?',
        '<p>The published draw will disappear. Private drafts are not deleted.</p>',
        'Unpublish',
        () => push('hide'),
      ),
    logout: () =>
      dirty || draft || pending
        ? ask(
            'Discard unsaved changes?',
            '<p>Sign out without saving your edits?</p>',
            'Sign out',
            logout,
          )
        : logout(),
    room: ({ index }) =>
      ask(
        'Room name',
        `<label>Venue or room<input id="room" value="${esc(s.round.rooms[index].label || 'Room ' + pad(+index + 1))}" maxlength="36" required></label>`,
        'Save name',
        () => {
          const name = clean($('#room').value);
          if (
            !name ||
            s.round.rooms.some(
              (r, i) => i !== +index && r.label?.toLowerCase() === name.toLowerCase(),
            )
          )
            throw Error('Use a unique room name.');
          s.round.rooms[index].label = name;
          persist();
          render();
        },
      ),
    rename: ({ index }) =>
      ask(
        'Edit member',
        `<label>Display name<input required id="member" maxlength="36" value="${esc((draft || s.roster)[index].name)}"></label><p>Previous rounds retain the old name. Matching uses exact names.</p>`,
        'Apply',
        () => {
          const list = structuredClone(draft || s.roster);
          list[index].name = clean($('#member').value);
          validate(list);
          draft = list;
          render();
        },
      ),
    draw: () => navigate('draw'),
    roster: () => navigate('roster'),
    history: () => navigate('history'),
    new: () => setSession(true),
    edit: () => setSession(false),
    sessions,
    close: () => modal.close(),
    open: ({ index }) => {
      modal.close();
      changeSession(+index);
    },
    delete: ({ index }) =>
      ask(
        'Delete session?',
        `<p>Delete ${esc(data.sessions[index].title)} and all its rounds from this workspace? This cannot be undone.</p>`,
        'Delete session',
        () => {
          data.sessions.splice(index, 1);
          if (!data.sessions.length) data.sessions.push(session('Weekly spar', 'BP'));
          changeSession(Math.max(0, data.sessions.indexOf(s)));
        },
      ),
    add: addNames,
    remove: ({ index }) => updateRoster(+index),
    discard: () => {
      draft = null;
      pending = '';
      render();
    },
    generate: () => saveRoster(true),
    saveRoster: () => saveRoster(false),
    swap: ({ name }) => switchSeat(name),
    motion: () =>
      ask(
        'Round motion',
        `<label>Motion<textarea id="motion" maxlength="320" rows="4" placeholder="This House would…">${esc(s.motion)}</textarea></label><p>Leave blank until the motion is released.</p><a href="https://www.smvitdebsoc.com/session" target="_blank" rel="noopener">Open DebSoc’s motion engine ${icon('external')}</a>`,
        'Save motion',
        () => {
          s.motion = clean($('#motion').value);
          persist();
          render();
        },
      ),
    shuffle: () =>
      ask(
        'Auto-pair this round?',
        '<p>Only checked-in names are used. Ties are shuffled, with priority for people with fewer turns. This replaces manual seats. Viewers won’t see it until you publish.</p>',
        'Auto-pair',
        () => {
          const next = draw(s.roster, s.format, s.history);
          next.rooms.forEach((room, i) => (room.label = s.round.rooms[i].label));
          s.round = next;
          persist();
          render();
        },
      ),
    finish,
    details: () =>
      ask(
        'Pairing rules',
        `<p>Each ${s.format} room needs ${capacity(s.roster, s.format).size} speakers and one chair. Only complete rooms open.</p><p>Manual seating follows the roster. With Auto-pair, people with fewer turns in their role go first. Ties are shuffled. Then the draw tries to avoid past teammates and to alternate sides. Manual swaps override those preferences.</p><p><b>${repeats(s.round, s.history)} repeat pair(s)</b> in this draw compared with completed rounds in this session. A reshuffle does not enter the history.</p>`,
      ),
    share: () => share(s.round, s.history.length + 1, s.motion),
    past: ({ index }) => share(s.history[index], +index + 1, s.history[index].motion),
    copy: async () => {
      const area = $('#message');
      area.focus();
      area.select();
      try {
        await navigator.clipboard.writeText(area.value);
      } catch {
        if (!document.execCommand('copy')) {
          fail(Error('Press Ctrl+C or use the selection menu to copy.'));
          return;
        }
      }
      modal.close();
      notify('Draw copied');
    },
    print: () => {
      const out = document.createElement('pre');
      out.textContent = $('#message').value;
      document.body.append(out);
      window.print();
      out.remove();
    },
    project: () => {
      project = true;
      render();
      window.scrollTo(0, 0);
    },
    exit: () => {
      project = false;
      render();
    },
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const action = b.dataset.act;
    if (action === 'confirm') return;
    if (busy) {
      notify('Wait for the current save to finish.');
      return;
    }
    try {
      if (
        (draft || pending.trim()) &&
        ['new', 'sessions', 'history', 'draw', 'edit', 'publish', 'save', 'hide'].includes(action)
      ) {
        throw Error('Save or discard your roster changes first.');
      }
      Promise.resolve(actions[action](b.dataset)).catch(fail);
    } catch (err) {
      fail(err);
    }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'names') {
      pending = e.target.value;
      $('#saveStatus').textContent = pending || draft || dirty ? 'Unsaved changes' : 'Draft saved';
    }
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'role') role = t.value;
    if (t.hasAttribute('data-check')) updateRoster(t.dataset.check, { present: t.checked });
    if (t.hasAttribute('data-role')) updateRoster(t.dataset.role, { role: t.value });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && project) actions.exit();
  });
  window.addEventListener('beforeunload', (e) => {
    if (dirty || draft || pending.trim()) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  render();
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload();
  });
  setInterval(async () => {
    try {
      const status = await api('status');
      if (status.state !== 'admin') {
        dirty = false;
        pending = '';
        draft = null;
        location.replace('/admin');
      }
    } catch {}
  }, 30000);
}
