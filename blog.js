// blog.js — page-specific logic for blog.html
// Listens for the 'finac-auth' event from auth-widget.js to gate the composer.

import { auth, db } from "./firebase-init.js";
import { openAuthModal } from "./auth-widget.js";
import {
  collection, addDoc, query, orderBy, limit, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const composerLocked = document.getElementById('composerLocked');
const composerSigninBtn = document.getElementById('composerSigninBtn');
const postForm = document.getElementById('postForm');
const postTitle = document.getElementById('postTitle');
const postBody = document.getElementById('postBody');
const blogList = document.getElementById('blogList');
const blogEmpty = document.getElementById('blogEmpty');

composerSigninBtn.addEventListener('click', openAuthModal);

window.addEventListener('finac-auth', (e) => {
  const user = e.detail.user;
  if(user){
    composerLocked.style.display = 'none';
    postForm.style.display = 'block';
  } else {
    composerLocked.style.display = 'block';
    postForm.style.display = 'none';
  }
});

postForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = postTitle.value.trim();
  const body = postBody.value.trim();
  if(!title || !body || !auth.currentUser) return;
  try{
    await addDoc(collection(db, 'blogs'), {
      title,
      body,
      uid: auth.currentUser.uid,
      email: auth.currentUser.email || 'anonymous',
      createdAt: serverTimestamp()
    });
    postTitle.value = '';
    postBody.value = '';
  } catch(err){
    console.error('Publish failed:', err.message);
  }
});

function timeAgo(date){
  if(!date) return 'just now';
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if(seconds < 60) return 'just now';
  const mins = Math.floor(seconds / 60);
  if(mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if(hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

const blogsQuery = query(collection(db, 'blogs'), orderBy('createdAt', 'desc'), limit(30));
onSnapshot(blogsQuery, (snapshot) => {
  if(snapshot.empty){
    blogList.innerHTML = '';
    blogList.appendChild(blogEmpty);
    return;
  }
  blogList.innerHTML = '';
  snapshot.forEach((doc) => {
    const data = doc.data();
    const name = (data.email || 'anon').split('@')[0];
    const when = data.createdAt ? timeAgo(data.createdAt.toDate()) : 'just now';

    const card = document.createElement('article');
    card.className = 'blog-card';
    card.innerHTML = `
      <div class="blog-meta">By ${name} — ${when}</div>
      <h3></h3>
      <p></p>
    `;
    card.querySelector('h3').textContent = data.title || '';
    card.querySelector('p').textContent = data.body || '';
    blogList.appendChild(card);
  });
}, (err) => {
  console.error('Blog listener error:', err.message);
});
