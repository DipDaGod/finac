// Home dashboard: public community feed plus Finnhub market quotes.
// Quotes are fetched through the Netlify Function so the token never reaches the browser.

import { auth, db } from './firebase-init.js';
import { openAuthModal } from './auth-widget.js';
import { addDoc, collection, limit, onSnapshot, orderBy, query, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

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
  article.innerHTML = `<div class="dash-post-avatar"></div><div><div class="dash-post-meta"><b></b><span></span><time></time></div><p></p><div class="dash-post-actions">♡ Discuss&nbsp;&nbsp;&nbsp;↗ Share&nbsp;&nbsp;&nbsp;⌑ Save</div></div>`;
  const avatar = article.querySelector('.dash-post-avatar');
  if(post.photoURL){
    const image = document.createElement('img'); image.src = post.photoURL; image.alt = ''; avatar.appendChild(image);
  } else avatar.textContent = initial;
  article.querySelector('.dash-post-meta b').textContent = label;
  article.querySelector('.dash-post-meta span').textContent = `@${post.username || 'member'}`;
  article.querySelector('time').textContent = time;
  article.querySelector('p').textContent = post.text || '';
  return article;
}

onSnapshot(query(collection(db, 'communityPosts'), orderBy('createdAt', 'desc'), limit(20)), (snapshot) => {
  if(snapshot.empty){
    dashboardFeed.innerHTML = '<p class="dash-empty">No community posts yet. Be the first to share an insight.</p>';
    return;
  }
  dashboardFeed.replaceChildren(...snapshot.docs.map((entry) => renderPost(entry.data())));
}, (error) => {
  console.error('Dashboard feed failed:', error.message);
  dashboardFeed.innerHTML = '<p class="dash-empty">The community feed is unavailable right now.</p>';
});

dashboardComposeButton.addEventListener('click', () => {
  if(!auth.currentUser){ openAuthModal(); return; }
  window.location.href = 'community.html';
});

dashboardSearch.addEventListener('keydown', (event) => {
  if(event.key !== 'Enter') return;
  const term = dashboardSearch.value.trim();
  if(!term) return;
  window.location.href = `community.html?search=${encodeURIComponent(term)}`;
});

renderNews(fallbackNews);
loadMarket();
setInterval(loadMarket, 60000);
