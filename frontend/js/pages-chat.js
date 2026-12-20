// Player-to-player chat: inbox and conversation. New messages arrive by polling (every 3 s while the chat is open, slower when the tab is hidden).
import { icon } from './icons.js';
import { go, here, h, api, state, toast, spinner, empty, errorBox } from './core.js';

const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

export async function chats(main) {
  if (!state.user) { sessionStorage.setItem('fieldin_after', here()); go('/login'); return; }
  main.replaceChildren(h('div', { class: 'page-head' }, h('h1', null, 'Messages'), h('p', null, 'Chat with players to plan a game.')), spinner());
  try {
    const { conversations } = await api('/chats');
    main.replaceChildren(h('div', { class: 'page-head' }, h('h1', null, 'Messages'), h('p', null, 'Chat with players to plan a game.')),
      conversations.length ? h('div', { class: 'stack' }, conversations.map((c) => h('a', { class: 'card chat-item', href: '/chat/' + c.id },
        h('div', { class: 'row spread' }, h('b', null, c.other.name), c.unread > 0 && h('span', { class: 'badge-dot static', 'aria-label': `${c.unread} unread` }, c.unread > 9 ? '9+' : c.unread)),
        h('p', { class: 'small muted', cls: 'u-63e775' }, c.lastMessage ? (c.lastMessage.length > 90 ? c.lastMessage.slice(0, 90) + '…' : c.lastMessage) : 'No messages yet. Say hello!'))))
        : empty('No messages yet', 'Open a player\'s profile and tap Message to start a chat.', h('a', { class: 'btn sm', href: '/players' }, 'Find players')));
  } catch (e) { main.replaceChildren(errorBox(e)); }
}

export async function chatPage(main, { id }) {
  if (!state.user) { sessionStorage.setItem('fieldin_after', here()); go('/login'); return; }
  main.replaceChildren(spinner());
  const seen = new Set(); let lastId = 0; let stopped = false; let blocked = false; let other = null;
  const list = h('div', { class: 'msg-list', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversation' });
  const input = h('textarea', { rows: 1, maxlength: 1000, placeholder: 'Type a message', 'aria-label': 'Message' });
  const sendBtn = h('button', { class: 'btn', type: 'button' }, 'Send');
  const notice = h('p', { class: 'alert err', style: 'display:none', role: 'status' }, "You can't send messages in this chat.");
  const blockBtn = h('button', { class: 'btn ghost sm', type: 'button' }, 'Block');
  let lastDay = '';

  const nearBottom = () => list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  const add = (m) => {
    if (seen.has(m.id)) return; seen.add(m.id); lastId = Math.max(lastId, m.id);
    const d = day(m.createdAt); if (d !== lastDay) { lastDay = d; list.append(h('p', { class: 'msg-day small muted' }, d)); }
    list.append(h('div', { class: 'msg ' + (m.mine ? 'mine' : 'theirs') }, h('p', null, m.body), h('span', { class: 'msg-time' }, time(m.createdAt))));
  };
  const markRead = () => api(`/chats/${id}/read`, { method: 'POST', body: {} }).then(() => window.dispatchEvent(new Event('fieldin:chat-read'))).catch(() => {});
  const applyBlocked = (b) => { blocked = b; notice.style.display = b ? '' : 'none'; input.disabled = sendBtn.disabled = b; blockBtn.textContent = b ? 'Unblock' : 'Block'; };

  async function poll() {
    if (stopped) return;
    if (!document.body.contains(list) || location.pathname !== '/chat/' + id) { stopped = true; return; } // the person left this chat
    try {
      const d = await api(`/chats/${id}/messages?after=${lastId}`);
      const stick = nearBottom(); const incoming = d.messages.filter((m) => !m.mine && !seen.has(m.id));
      d.messages.forEach(add); applyBlocked(d.blocked);
      if (d.messages.length && stick) list.scrollTop = list.scrollHeight;
      if (incoming.length) markRead();
    } catch { /* offline: try again on the next tick */ }
    setTimeout(poll, document.hidden ? 15000 : 3000);
  }

  async function send() {
    const body = input.value.trim(); if (!body || blocked) return;
    sendBtn.disabled = true;
    try { const { message } = await api(`/chats/${id}/messages`, { method: 'POST', body: { body } }); input.value = ''; add(message); list.scrollTop = list.scrollHeight; }
    catch (e) { toast(e.message, true); }
    sendBtn.disabled = blocked; input.focus();
  }
  sendBtn.onclick = send;
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
  blockBtn.onclick = async () => {
    try {
      if (!blocked) { if (!confirm(`Block ${other.name}? Neither of you will be able to send messages.`)) return; await api(`/users/${other.id}/block`, { method: 'PUT', body: {} }); applyBlocked(true); toast(`${other.name} is blocked`); }
      else { await api(`/users/${other.id}/block`, { method: 'DELETE' }); applyBlocked(false); toast('Unblocked'); }
    } catch (e) { toast(e.message, true); }
  };

  try {
    const d = await api(`/chats/${id}/messages`); other = d.other;
    d.messages.forEach(add);
    main.replaceChildren(h('div', { class: 'card chat stack' },
      h('div', { class: 'row spread' }, h('div', { class: 'row' }, h('a', { class: 'btn ghost sm', href: '/chats', 'aria-label': 'Back to messages' }, icon('arrow-left')), h('h2', { cls: 'u-116966' }, h('a', { href: '/player/' + other.id }, other.name))), blockBtn),
      list, notice, h('div', { class: 'chat-input' }, input, sendBtn),
      h('p', { class: 'small muted', cls: 'u-116966' }, 'Never share passwords or OTPs. Block anyone who bothers you.')));
    applyBlocked(d.blocked); list.scrollTop = list.scrollHeight; input.focus();
    if (d.messages.some((m) => !m.mine)) markRead();
    setTimeout(poll, 3000);
  } catch (e) { main.replaceChildren(errorBox(e)); }
}
