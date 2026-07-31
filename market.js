// Home dashboard: public community feed plus Finnhub market quotes.
// Quotes are fetched through the Netlify Function so the token never reaches the browser.

import { auth, db } from './firebase-init.js';
import { openAuthModal } from './auth-widget.js';
import { addDoc, arrayUnion, collection, deleteDoc, doc, getDoc, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const symbols = ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL'];
const fallbackQuotes = {
  AAPL:{ c:213.49, dp:0.82 }, MSFT:{ c:496.62, dp:1.14 }, NVDA:{ c:179.16, dp:2.31 }, AMZN:{ c:232.23, dp:-0.46 }, GOOGL:{ c:194.53, dp:0.67 }
};
const fallbackNews = [
  'Why position sizing matters more than finding the perfect stock.',
  'Three ways to read a company earnings call without getting lost in jargon.',
  'A beginner’s checklist before acting on a market headline.'
];

// Sample community posts. These render at the end of the live feed (or as the
// whole feed if it's empty) so the page never looks bare. One is deliberately
// written as a misleading "guaranteed returns / insider tip" post so the
// misinformation badge below has something realistic to demonstrate on.
const MISLEADING_TOOLTIP = 'We flag posts that make unverifiable claims — guaranteed returns, insider tips, "sure thing" trades — so members can spot financial misinformation before it costs them money. Always verify claims independently and never act on a tip alone.';
const demoPosts = [
  {
    id: 'demo-priya-sip', uid: 'demo-priya', fullName: 'Priya Sharma', username: 'priya.invests',
    timeLabel: '2h ago',
    text: 'Started my first SIP in a Nifty 50 index fund this month — ₹2,000/month, nothing fancy. Plan is to automate it and stop checking the NAV every day. Compounding needs boring patience more than perfect timing.'
  },
  {
    id: 'demo-rohan-trade', uid: 'demo-rohan', fullName: 'Rohan Mehta', username: 'rohanm_trades',
    timeLabel: '6h ago', type: 'trade', ticker: 'INFY', entry: '₹1,410', exit: '₹1,468', pnl: '+₹2,900',
    text: 'Booked a small swing on Infosys after the earnings beat. Sized it at 2% of the portfolio since IT sentiment has been choppy — small wins add up, no need to bet the account on one setup.'
  },
  {
    id: 'demo-anita-lesson', uid: 'demo-anita', fullName: 'Anita Rao', username: 'anita_learns',
    timeLabel: '9h ago',
    text: 'Lesson from last quarter: I sold a solid long-term holding out of panic during a 5% dip and missed the recovery. Writing down my thesis before I buy anything now, so future me has something to check against when it gets scary.'
  },
  {
    id: 'demo-vikram-misleading', uid: 'demo-vikram', fullName: 'Vikram Malhotra', username: 'vikram.tips',
    timeLabel: '1d ago', misleading: true,
    text: '🚨 GUARANTEED 10X ALERT 🚨 A friend who works at the company just tipped me off — this microcap is about to get acquired next week and the stock will explode. I am putting my ENTIRE savings in at market open tomorrow. This is a sure thing, get in before the news drops!'
  }
];
const dismissedDemoIds = new Set();

const tickerTape = document.getElementById('tickerTape');
const marketRows = document.getElementById('marketRows');
const watchlistRows = document.getElementById('watchlistRows');
const marketNews = document.getElementById('marketNews');
const marketStatus = document.getElementById('marketStatus');
const dashboardFeed = document.getElementById('dashboardFeed');
const dashboardComposeButton = document.getElementById('dashboardComposeButton');
const dashboardSearch = document.getElementById('dashboardSearch');

function formatPrice(value){
  return Number(value || 0).toLocaleString('en-US', { minimumFractionDigits:2, maximumFractionDigits:2 });
}

function changeClass(change){ return Number(change) >= 0 ? 'dash-positive' : 'dash-negative'; }
function signedChange(change){ return `${Number(change) >= 0 ? '+' : ''}${Number(change || 0).toFixed(2)}%`; }

function buildTickerItems(quotes){
  return symbols.map((symbol) => {
    const quote = quotes[symbol];
    const item = document.createElement('span');
    item.className = 'dash-ticker-item';
    item.innerHTML = `<b class="dash-ticker-symbol">${symbol}</b><span>${formatPrice(quote.c)}</span><strong class="${changeClass(quote.dp)}">${signedChange(quote.dp)}</strong>`;
    return item;
  });
}

function renderQuotes(quotes, isLive){
  // Render the ticker twice back-to-back so the CSS animation (which scrolls
  // exactly -50%) loops seamlessly with no visible jump.
  tickerTape.replaceChildren(...buildTickerItems(quotes), ...buildTickerItems(quotes));

  marketRows.replaceChildren(...symbols.map((symbol) => {
    const quote = quotes[symbol];
    const row = document.createElement('div');
    row.className = 'dash-market-row';
    row.innerHTML = `<span class="dash-market-symbol">${symbol}</span><div><div class="dash-market-value">${formatPrice(quote.c)}</div><div class="dash-market-change ${changeClass(quote.dp)}">${signedChange(quote.dp)}</div></div>`;
    return row;
  }));

  watchlistRows.replaceChildren(...symbols.slice(0, 3).map((symbol) => {
    const quote = quotes[symbol];
    const row = document.createElement('div');
    row.className = 'dash-watch-row';
    row.innerHTML = `<div><b>${symbol}</b><span>US equity</span></div><div><strong>${formatPrice(quote.c)}</strong><em class="${changeClass(quote.dp)}">${signedChange(quote.dp)}</em></div>`;
    return row;
  }));
  marketStatus.textContent = isLive ? 'LIVE QUOTES' : 'ADD API KEY';
}

async function loadMarket(){
  try{
    const response = await fetch(`/.netlify/functions/market?symbols=${symbols.join(',')}`);
    if(!response.ok) throw new Error('Market function unavailable');
    const data = await response.json();
    renderQuotes(data.quotes, true);
  } catch(error){
    console.error('Finnhub market data failed:', error.message);
    renderQuotes(fallbackQuotes, false);
    marketStatus.textContent = 'MARKET UNAVAILABLE';
  }
}

function renderNews(items){
  marketNews.replaceChildren(...items.map((headline, index) => {
    const item = document.createElement('article');
    item.className = 'dash-news-item';
    item.textContent = headline;
    const meta = document.createElement('span');
    meta.textContent = `FINAC BRIEF · ${index + 1}`;
    item.appendChild(meta);
    return item;
  }));
}

function renderPost(post){
  const article = document.createElement('article');
  article.className = 'dash-post' + (post.misleading ? ' dash-post-misleading' : '');
  article.dataset.postUid = post.uid || '';
  article.dataset.postId = post.id || '';
  article.dataset.demo = demoPosts.some((d) => d.id === post.id) ? 'true' : 'false';

  const label = post.fullName || post.username || 'Finac member';
  const initial = label.charAt(0).toUpperCase();
  const date = post.createdAt?.toDate?.();
  const time = post.timeLabel || (date ? new Intl.DateTimeFormat('en', { month:'short', day:'numeric' }).format(date) : 'Just now');

  article.innerHTML = `${post.misleading ? '<div class="misleading-badge" tabindex="0">MISLEADING/UNVERIFYABLE INFO<span class="misleading-tooltip"></span></div>' : ''}<div class="dash-post-avatar"></div><div><div class="dash-post-meta"><b></b><span></span><time></time></div><p></p><div class="dash-trade-slot"></div><div class="dash-post-actions"><span>♡ Discuss</span><span>↗ Share</span><span>⌑ Save</span></div></div>`;

  if(post.misleading){
    article.querySelector('.misleading-tooltip').textContent = MISLEADING_TOOLTIP;
  }

  const avatar = article.querySelector('.dash-post-avatar');
  if(post.photoURL){
    const image = document.createElement('img'); image.src = post.photoURL; image.alt = ''; avatar.appendChild(image);
  } else avatar.textContent = initial;
  article.querySelector('.dash-post-meta b').textContent = label;
  article.querySelector('.dash-post-meta span').textContent = `@${post.username || 'member'}`;
  article.querySelector('time').textContent = time;
  article.querySelector('p').textContent = post.text || '';

  if(post.type === 'trade' && post.ticker){
    const pnlPositive = !String(post.pnl || '').trim().startsWith('-');
    const slot = article.querySelector('.dash-trade-slot');
    slot.innerHTML = `
      <div class="dash-trade-card">
        <div class="dash-trade-ticker">$${post.ticker}</div>
        <div class="dash-trade-prices">
          <div><span>ENTRY</span><b></b></div>
          <div class="dash-trade-arrow">→</div>
          <div><span>EXIT</span><b></b></div>
          <strong class="${pnlPositive ? 'dash-positive' : 'dash-negative'}"></strong>
        </div>
      </div>`;
    slot.querySelectorAll('.dash-trade-prices > div > b')[0].textContent = post.entry || '—';
    slot.querySelectorAll('.dash-trade-prices > div > b')[1].textContent = post.exit || '—';
    slot.querySelector('strong').textContent = post.pnl || '';
  }

  const actions = article.querySelector('.dash-post-actions');
  const isOwnPost = auth.currentUser && post.uid && post.uid === auth.currentUser.uid;
  if(auth.currentUser && post.uid && !isOwnPost){
    const blockBtn = document.createElement('button');
    blockBtn.type = 'button';
    blockBtn.className = 'post-action-btn block-post-btn';
    blockBtn.textContent = '🚫 Block';
    actions.appendChild(blockBtn);
  }
  if(isAdmin){
    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'post-action-btn delete-post-btn';
    deleteBtn.textContent = '🗑 Delete';
    actions.appendChild(deleteBtn);
  }

  return article;
}

// --- Feed state: live Firestore posts + demo posts, minus anything blocked ---
let allPosts = [];
let isAdmin = false;
let blockedUids = [];
let unsubscribeCurrentUserDoc = null;

function visiblePosts(term){
  const combined = [...allPosts, ...demoPosts.filter((p) => !dismissedDemoIds.has(p.id))]
    .filter((post) => !blockedUids.includes(post.uid));
  if(!term) return combined;
  return combined.filter((post) => {
    const haystack = `${post.text || ''} ${post.fullName || ''} ${post.username || ''} ${post.ticker || ''}`.toLowerCase();
    return haystack.includes(term);
  });
}

// The dashboard search box doubles as the site-wide search — it filters the
// live feed by post text, author name, or username (this replaces the member
// search that used to live on the now-removed community page).
function applySearchFilter(){
  const term = dashboardSearch.value.trim().toLowerCase();
  const posts = visiblePosts(term);
  if(!posts.length){
    dashboardFeed.innerHTML = term
      ? '<p class="dash-empty">No posts match your search.</p>'
      : '<p class="dash-empty">No community posts yet. Be the first to share an insight.</p>';
    return;
  }
  dashboardFeed.replaceChildren(...posts.map(renderPost));
}
dashboardSearch.addEventListener('input', applySearchFilter);

onSnapshot(query(collection(db, 'communityPosts'), orderBy('createdAt', 'desc'), limit(30)), (snapshot) => {
  allPosts = snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }));
  applySearchFilter();
}, (error) => {
  console.error('Dashboard feed failed:', error.message);
  dashboardFeed.innerHTML = '<p class="dash-empty">The community feed is unavailable right now.</p>';
});

// Track the signed-in member's admin flag (username "test") and block list,
// so the feed re-renders with the right actions whenever either changes.
window.addEventListener('finac-auth', (event) => {
  if(unsubscribeCurrentUserDoc){ unsubscribeCurrentUserDoc(); unsubscribeCurrentUserDoc = null; }
  const user = event.detail.user;
  if(!user){
    isAdmin = false;
    blockedUids = [];
    applySearchFilter();
    return;
  }
  unsubscribeCurrentUserDoc = onSnapshot(doc(db, 'users', user.uid), (snap) => {
    const data = snap.exists() ? snap.data() : {};
    isAdmin = data.username === 'test';
    blockedUids = Array.isArray(data.blockedUsers) ? data.blockedUsers : [];
    applySearchFilter();
  }, (error) => console.error('Could not load account state:', error.message));
});

// Delegate clicks for Block / Delete actions on rendered posts.
dashboardFeed.addEventListener('click', async (event) => {
  const card = event.target.closest('.dash-post');
  if(!card) return;

  if(event.target.closest('.block-post-btn')){
    const targetUid = card.dataset.postUid;
    if(!targetUid || !auth.currentUser) return;
    if(!confirm('Block this member? You will no longer see their posts.')) return;
    try{
      await updateDoc(doc(db, 'users', auth.currentUser.uid), { blockedUsers: arrayUnion(targetUid) });
    } catch(error){
      console.error('Block failed:', error.message);
    }
    return;
  }

  if(event.target.closest('.delete-post-btn')){
    if(!isAdmin) return;
    if(!confirm('Delete this post?')) return;
    if(card.dataset.demo === 'true'){
      dismissedDemoIds.add(card.dataset.postId);
      applySearchFilter();
    } else {
      try{
        await deleteDoc(doc(db, 'communityPosts', card.dataset.postId));
      } catch(error){
        console.error('Delete failed:', error.message);
      }
    }
  }
});

// --- Compose modal: New Post / Log Trade ---
const composeModalOverlay = document.getElementById('composeModalOverlay');
const composeClose = document.getElementById('composeClose');
const composeCancel = document.getElementById('composeCancel');
const composeForm = document.getElementById('composeForm');
const composeText = document.getElementById('composeText');
const composeAvatar = document.getElementById('composeAvatar');
const composeError = document.getElementById('composeError');
const composeCount = document.getElementById('composeCount');
const composeTabPost = document.getElementById('composeTabPost');
const composeTabTrade = document.getElementById('composeTabTrade');
const composeTradeFields = document.getElementById('composeTradeFields');
const composeSubmitBtn = document.getElementById('composeSubmitBtn');
const composeHashtags = document.getElementById('composeHashtags');
const tradeTicker = document.getElementById('tradeTicker');
const tradeEntry = document.getElementById('tradeEntry');
const tradeExit = document.getElementById('tradeExit');
const tradePnl = document.getElementById('tradePnl');
const headerShareBtn = document.getElementById('headerShareBtn');

let composeMode = 'post';

function setComposeMode(mode){
  composeMode = mode;
  composeTabPost.classList.toggle('active', mode === 'post');
  composeTabTrade.classList.toggle('active', mode === 'trade');
  composeTradeFields.style.display = mode === 'trade' ? 'grid' : 'none';
  composeText.placeholder = mode === 'trade'
    ? 'Describe your trade — entry, thesis, and what you learned…'
    : 'Share a market insight, win, or observation…';
  composeSubmitBtn.textContent = mode === 'trade' ? 'Post Trade' : 'Publish';
}
composeTabPost.addEventListener('click', () => setComposeMode('post'));
composeTabTrade.addEventListener('click', () => setComposeMode('trade'));

composeHashtags.addEventListener('click', (event) => {
  const chip = event.target.closest('.hashtag-chip');
  if(!chip) return;
  const tag = chip.textContent.trim();
  const needsSpace = composeText.value && !composeText.value.endsWith(' ');
  composeText.value = `${composeText.value}${needsSpace ? ' ' : ''}${tag} `.slice(0, 280);
  composeText.dispatchEvent(new Event('input'));
  composeText.focus();
});

composeText.addEventListener('input', () => {
  composeCount.textContent = 280 - composeText.value.length;
});

function closeCompose(){
  composeModalOverlay.classList.remove('open');
}
composeClose.addEventListener('click', closeCompose);
composeCancel.addEventListener('click', closeCompose);
composeModalOverlay.addEventListener('click', (event) => {
  if(event.target === composeModalOverlay) closeCompose();
});

async function openCompose(){
  if(!auth.currentUser){ openAuthModal(); return; }
  composeError.classList.remove('show');
  composeForm.reset();
  composeCount.textContent = '280';
  setComposeMode('post');
  composeAvatar.textContent = '?';
  composeAvatar.innerHTML = '';
  try{
    const profileSnap = await getDoc(doc(db, 'users', auth.currentUser.uid));
    const profile = profileSnap.exists() ? profileSnap.data() : {};
    const label = profile.fullName || profile.username || auth.currentUser.email || 'F';
    if(profile.photoURL){
      const image = document.createElement('img'); image.src = profile.photoURL; image.alt = '';
      composeAvatar.appendChild(image);
    } else {
      composeAvatar.textContent = label.charAt(0).toUpperCase();
    }
  } catch(error){
    console.error('Could not load profile for composer:', error.message);
    composeAvatar.textContent = (auth.currentUser.email || 'F').charAt(0).toUpperCase();
  }
  composeModalOverlay.classList.add('open');
}

dashboardComposeButton.addEventListener('click', openCompose);
headerShareBtn.addEventListener('click', openCompose);

composeForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const user = auth.currentUser;
  if(!user) return;
  const text = composeText.value.trim();
  if(!text){
    composeError.textContent = 'Write something before posting.';
    composeError.classList.add('show');
    return;
  }
  if(composeMode === 'trade' && !tradeTicker.value.trim()){
    composeError.textContent = 'Add a ticker for the trade.';
    composeError.classList.add('show');
    return;
  }
  composeError.classList.remove('show');
  composeSubmitBtn.disabled = true;
  const originalLabel = composeSubmitBtn.textContent;
  composeSubmitBtn.textContent = 'Posting…';
  try{
    const profileSnap = await getDoc(doc(db, 'users', user.uid));
    const author = profileSnap.exists() ? profileSnap.data() : {};
    const payload = {
      text,
      uid: user.uid,
      fullName: author.fullName || user.displayName || null,
      username: author.username || null,
      photoURL: author.photoURL || user.photoURL || null,
      createdAt: serverTimestamp()
    };
    if(composeMode === 'trade'){
      payload.type = 'trade';
      payload.ticker = tradeTicker.value.trim().toUpperCase();
      payload.entry = tradeEntry.value.trim();
      payload.exit = tradeExit.value.trim();
      payload.pnl = tradePnl.value.trim();
    }
    await addDoc(collection(db, 'communityPosts'), payload);
    closeCompose();
  } catch(error){
    composeError.textContent = error.message || 'Could not publish — try again.';
    composeError.classList.add('show');
  } finally {
    composeSubmitBtn.disabled = false;
    composeSubmitBtn.textContent = originalLabel;
  }
});

renderNews(fallbackNews);
loadMarket();
setInterval(loadMarket, 60000);
