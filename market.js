// Home dashboard: public community feed plus Finnhub market quotes.
// Quotes are fetched through the Netlify Function so the token never reaches the browser.

import { auth, db } from './firebase-init.js';
import { openAuthModal } from './auth-widget.js';
import { addDoc, collection, doc, getDoc, limit, onSnapshot, orderBy, query, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const symbols = ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL'];
const fallbackQuotes = {
  AAPL:{ c:213.49, dp:0.82 }, MSFT:{ c:496.62, dp:1.14 }, NVDA:{ c:179.16, dp:2.31 }, AMZN:{ c:232.23, dp:-0.46 }, GOOGL:{ c:194.53, dp:0.67 }
};
const fallbackNews = [
  'Why position sizing matters more than finding the perfect stock.',
  'Three ways to read a company earnings call without getting lost in jargon.',
  'A beginner’s checklist before acting on a market headline.'
];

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

function renderQuotes(quotes, isLive){
  tickerTape.replaceChildren(...symbols.map((symbol) => {
    const quote = quotes[symbol];
    const item = document.createElement('span');
    item.className = 'dash-ticker-item';
    item.innerHTML = `<b class="dash-ticker-symbol">${symbol}</b><span>${formatPrice(quote.c)}</span><strong class="${changeClass(quote.dp)}">${signedChange(quote.dp)}</strong>`;
    return item;
  }));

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
  article.className = 'dash-post';
  const label = post.fullName || post.username || 'Finac member';
  const initial = label.charAt(0).toUpperCase();
  const date = post.createdAt?.toDate?.();
  const time = date ? new Intl.DateTimeFormat('en', { month:'short', day:'numeric' }).format(date) : 'Just now';
  article.innerHTML = `<div class="dash-post-avatar"></div><div><div class="dash-post-meta"><b></b><span></span><time></time></div><p></p><div class="dash-trade-slot"></div><div class="dash-post-actions">♡ Discuss&nbsp;&nbsp;&nbsp;↗ Share&nbsp;&nbsp;&nbsp;⌑ Save</div></div>`;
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
  return article;
}

let allPosts = [];
function renderFeed(posts){
  if(!posts.length){
    dashboardFeed.innerHTML = '<p class="dash-empty">No community posts yet. Be the first to share an insight.</p>';
    return;
  }
  dashboardFeed.replaceChildren(...posts.map(renderPost));
}

onSnapshot(query(collection(db, 'communityPosts'), orderBy('createdAt', 'desc'), limit(30)), (snapshot) => {
  allPosts = snapshot.docs.map((entry) => entry.data());
  applySearchFilter();
}, (error) => {
  console.error('Dashboard feed failed:', error.message);
  dashboardFeed.innerHTML = '<p class="dash-empty">The community feed is unavailable right now.</p>';
});

// The dashboard search box doubles as the site-wide search — it filters the
// live feed by post text, author name, or username (this replaces the member
// search that used to live on the now-removed community page).
function applySearchFilter(){
  const term = dashboardSearch.value.trim().toLowerCase();
  if(!term){ renderFeed(allPosts); return; }
  const filtered = allPosts.filter((post) => {
    const haystack = `${post.text || ''} ${post.fullName || ''} ${post.username || ''} ${post.ticker || ''}`.toLowerCase();
    return haystack.includes(term);
  });
  if(!filtered.length){
    dashboardFeed.innerHTML = '<p class="dash-empty">No posts match your search.</p>';
  } else {
    dashboardFeed.replaceChildren(...filtered.map(renderPost));
  }
}
dashboardSearch.addEventListener('input', applySearchFilter);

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
