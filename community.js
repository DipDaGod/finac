// Community feed and registered-member directory.
// Member data deliberately exposes only public profile fields: name, username, and photo.

import { auth, db } from "./firebase-init.js";
import { openAuthModal } from "./auth-widget.js";
import {
  addDoc, collection, doc, getDoc, limit, onSnapshot, orderBy, query, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const composerLocked = document.getElementById('composerLocked');
const composerSigninBtn = document.getElementById('composerSigninBtn');
const postForm = document.getElementById('postForm');
const postText = document.getElementById('postText');
const feedList = document.getElementById('feedList');
const feedEmpty = document.getElementById('feedEmpty');

const memberSearch = document.getElementById('memberSearch');
const clearMemberSearch = document.getElementById('clearMemberSearch');
const memberResults = document.getElementById('memberResults');
const memberEmpty = document.getElementById('memberEmpty');
const memberCount = document.getElementById('memberCount');

let members = [];

composerSigninBtn.addEventListener('click', openAuthModal);

window.addEventListener('finac-auth', (event) => {
  const isSignedIn = Boolean(event.detail.user);
  composerLocked.style.display = isSignedIn ? 'none' : 'block';
  postForm.style.display = isSignedIn ? 'block' : 'none';
});

function createMemberCard(member){
  const card = document.createElement('article');
  card.className = 'member-card';
  const avatar = document.createElement('div');
  avatar.className = 'member-avatar';
  const label = member.fullName || member.username || 'Finac member';
  if(member.photoURL){
    const image = document.createElement('img');
    image.src = member.photoURL;
    image.alt = '';
    avatar.appendChild(image);
  } else {
    avatar.textContent = label.charAt(0).toUpperCase();
  }
  const details = document.createElement('div');
  details.style.minWidth = '0';
  const name = document.createElement('div');
  name.className = 'member-name';
  name.textContent = label;
  const handle = document.createElement('div');
  handle.className = 'member-handle';
  handle.textContent = `@${member.username || 'member'}`;
  details.append(name, handle);
  card.append(avatar, details);
  return card;
}

function renderMembers(){
  const term = memberSearch.value.trim().toLowerCase().replace(/^@/, '');
  clearMemberSearch.hidden = !memberSearch.value;

  if(!term){
    memberResults.replaceChildren();
    memberEmpty.hidden = false;
    memberEmpty.textContent = 'Start typing to find a registered member.';
    memberCount.textContent = members.length
      ? `Search ${members.length} registered ${members.length === 1 ? 'member' : 'members'}`
      : 'No registered members yet';
    return;
  }

  const visibleMembers = members.filter((member) => {
    const name = (member.fullName || '').toLowerCase();
    const username = (member.username || '').toLowerCase();
    return name.includes(term) || username.includes(term);
  });
  memberResults.replaceChildren(...visibleMembers.map(createMemberCard));
  memberEmpty.hidden = visibleMembers.length !== 0;
  memberEmpty.textContent = 'No members match that search yet.';
  memberCount.textContent = term
    ? `${visibleMembers.length} of ${members.length} members`
    : `${members.length} registered ${members.length === 1 ? 'member' : 'members'}`;
}

memberSearch.addEventListener('input', renderMembers);
clearMemberSearch.addEventListener('click', () => {
  memberSearch.value = '';
  renderMembers();
  memberSearch.focus();
});

onSnapshot(collection(db, 'users'), (snapshot) => {
  members = snapshot.docs.map((userDoc) => ({ id:userDoc.id, ...userDoc.data() }));
  memberResults.setAttribute('aria-busy', 'false');
  renderMembers();
}, (error) => {
  console.error('Member directory failed:', error.message);
  memberResults.setAttribute('aria-busy', 'false');
  memberCount.textContent = 'Members unavailable';
  memberEmpty.hidden = false;
  memberEmpty.textContent = 'Unable to load members right now. Please try again later.';
});

postForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = postText.value.trim();
  const user = auth.currentUser;
  if(!text || !user) return;
  try {
    const profile = await getDoc(doc(db, 'users', user.uid));
    const author = profile.exists() ? profile.data() : {};
    await addDoc(collection(db, 'communityPosts'), {
      text,
      uid:user.uid,
      fullName:author.fullName || user.displayName || null,
      username:author.username || null,
      photoURL:author.photoURL || user.photoURL || null,
      createdAt:serverTimestamp()
    });
    postText.value = '';
  } catch(error) {
    console.error('Community post failed:', error.message);
  }
});

function timeAgo(date){
  if(!date) return 'just now';
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if(seconds < 60) return 'just now';
  if(seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if(seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

const postsQuery = query(collection(db, 'communityPosts'), orderBy('createdAt', 'desc'), limit(30));
onSnapshot(postsQuery, (snapshot) => {
  if(snapshot.empty){
    feedList.replaceChildren(feedEmpty);
    return;
  }
  feedList.replaceChildren(...snapshot.docs.map((postDoc) => {
    const post = postDoc.data();
    const card = document.createElement('article');
    card.className = 'feed-post';
    card.innerHTML = '<div class="feed-avatar"></div><div class="feed-body"><b></b><p></p></div><time class="feed-time"></time>';
    card.querySelector('.feed-avatar').textContent = 'F';
    card.querySelector('.feed-body b').textContent = 'Finac member';
    card.querySelector('.feed-body p').textContent = post.text || '';
    card.querySelector('.feed-time').textContent = post.createdAt ? timeAgo(post.createdAt.toDate()) : 'just now';
    return card;
  }));
}, (error) => console.error('Community feed failed:', error.message));
