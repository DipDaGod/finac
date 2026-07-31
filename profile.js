// profile.js — page-specific logic for profile.html
// Listens for 'finac-auth' from auth-widget.js, binds a live Firestore doc for the
// signed-in user's profile/stats, and handles the edit-profile form.

import {
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc, getDoc, setDoc, onSnapshot, collection, updateDoc, deleteDoc, arrayRemove
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  ref, uploadBytes, getDownloadURL
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";
import { auth, db, storage } from "./firebase-init.js";
import { openAuthModal } from "./auth-widget.js";

const signedOutState = document.getElementById('signedOutState');
const dashboardState = document.getElementById('dashboardState');
const profileSigninBtn = document.getElementById('profileSigninBtn');
const logoutBtn = document.getElementById('logoutBtn');

const avatarCircle = document.getElementById('avatarCircle');
const displayFullName = document.getElementById('displayFullName');
const displayUsername = document.getElementById('displayUsername');
const displayEmail = document.getElementById('displayEmail');
const statSavings = document.getElementById('statSavings');
const statExpenses = document.getElementById('statExpenses');
const statPosts = document.getElementById('statPosts');
const badgeRow = document.getElementById('badgeRow');
const statStreak = document.getElementById('statStreak');
const adminBadge = document.getElementById('adminBadge');

const blockedList = document.getElementById('blockedList');
const adminSectionHead = document.getElementById('adminSectionHead');
const adminSpacer = document.getElementById('adminSpacer');
const adminHint = document.getElementById('adminHint');
const adminUserList = document.getElementById('adminUserList');

const editProfileBtn = document.getElementById('editProfileBtn');
const editProfileModalOverlay = document.getElementById('editProfileModalOverlay');
const editProfileClose = document.getElementById('editProfileClose');
const editProfileForm = document.getElementById('editProfileForm');
const editProfileError = document.getElementById('editProfileError');
const editFullName = document.getElementById('editFullName');
const editUsername = document.getElementById('editUsername');
const editUsernameStatus = document.getElementById('editUsernameStatus');
const editPhotoFile = document.getElementById('editPhotoFile');
const editAvatarPreview = document.getElementById('editAvatarPreview');
const editSaveBtn = document.getElementById('editSaveBtn');

let unsubscribeUserDoc = null;
let currentUserData = null;
let usernameCheckTimer = null;
let editUsernameAvailable = true; // true when unchanged from current username

function normalizeUsername(raw){
  return raw.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
}

profileSigninBtn.addEventListener('click', openAuthModal);

logoutBtn.addEventListener('click', () => signOut(auth));

function renderProfile(data){
  currentUserData = data;
  const initial = (data.fullName || data.username || '?').charAt(0).toUpperCase();
  if(data.photoURL){
    avatarCircle.innerHTML = `<img src="${data.photoURL}" alt="${data.fullName || 'Profile'}" />`;
  } else {
    avatarCircle.textContent = initial;
  }
  displayFullName.textContent = data.fullName || 'Unnamed';
  displayUsername.textContent = `@${data.username || 'unknown'}`;
  displayEmail.textContent = data.email || data.phoneNumber || '—';

  statSavings.textContent = `₹${Number(data.totalSavings || 0).toLocaleString('en-IN')}`;
  statExpenses.textContent = `₹${Number(data.totalExpenses || 0).toLocaleString('en-IN')}`;
  statPosts.textContent = Number(data.communityPosts || 0);

  if(Array.isArray(data.badges) && data.badges.length){
    badgeRow.innerHTML = '';
    data.badges.forEach(b => {
      const chip = document.createElement('span');
      chip.className = 'badge-chip';
      chip.textContent = `🏅 ${b}`;
      badgeRow.appendChild(chip);
    });
  } else {
    badgeRow.innerHTML = '<span style="font-family:var(--font-ledger); color:var(--text-faint); font-size:0.85rem;">No badges yet.</span>';
  }
  statStreak.textContent = Number(data.streak || 0);

  const isAdmin = data.username === 'test';
  adminBadge.style.display = isAdmin ? 'inline-block' : 'none';
  adminSectionHead.style.display = isAdmin ? 'flex' : 'none';
  adminSpacer.style.display = isAdmin ? 'block' : 'none';
  adminHint.style.display = isAdmin ? 'block' : 'none';
  adminUserList.style.display = isAdmin ? 'grid' : 'none';

  renderBlockedList();
  renderAdminList();
}

// --- Blocked members + admin panel (all backed by the 'users' collection) ---
let allMembersCache = [];
onSnapshot(collection(db, 'users'), (snapshot) => {
  allMembersCache = snapshot.docs.map((memberDoc) => ({ id: memberDoc.id, ...memberDoc.data() }));
  renderBlockedList();
  renderAdminList();
}, (error) => console.error('Member directory failed:', error.message));

function renderBlockedList(){
  if(!currentUserData) return;
  const blocked = Array.isArray(currentUserData.blockedUsers) ? currentUserData.blockedUsers : [];
  if(!blocked.length){
    blockedList.innerHTML = '<span style="font-family:var(--font-ledger); color:var(--text-faint); font-size:0.85rem;">You haven\'t blocked anyone.</span>';
    return;
  }
  blockedList.innerHTML = '';
  blocked.forEach((uid) => {
    const person = allMembersCache.find((member) => member.id === uid);
    const row = document.createElement('div');
    row.className = 'blocked-row';
    row.innerHTML = '<div><div class="row-name"></div><div class="row-handle"></div></div><button type="button" class="row-btn unblock">Unblock</button>';
    row.dataset.uid = uid;
    row.querySelector('.row-name').textContent = person?.fullName || 'Former member';
    row.querySelector('.row-handle').textContent = `@${person?.username || 'unknown'}`;
    blockedList.appendChild(row);
  });
}

blockedList.addEventListener('click', async (event) => {
  const btn = event.target.closest('.unblock');
  if(!btn || !auth.currentUser) return;
  const uid = btn.closest('.blocked-row').dataset.uid;
  try{
    await updateDoc(doc(db, 'users', auth.currentUser.uid), { blockedUsers: arrayRemove(uid) });
  } catch(error){
    console.error('Unblock failed:', error.message);
  }
});

function renderAdminList(){
  if(!currentUserData || currentUserData.username !== 'test') return;
  adminUserList.innerHTML = '';
  allMembersCache
    .filter((member) => member.id !== auth.currentUser?.uid)
    .forEach((member) => {
      const row = document.createElement('div');
      row.className = 'admin-user-row';
      row.innerHTML = '<div><div class="row-name"></div><div class="row-handle"></div></div><button type="button" class="row-btn delete-account-btn">Delete Account</button>';
      row.dataset.uid = member.id;
      row.dataset.username = member.username || '';
      row.querySelector('.row-name').textContent = member.fullName || 'Unnamed';
      row.querySelector('.row-handle').textContent = `@${member.username || 'unknown'}`;
      adminUserList.appendChild(row);
    });
}

adminUserList.addEventListener('click', async (event) => {
  const btn = event.target.closest('.delete-account-btn');
  if(!btn) return;
  const row = btn.closest('.admin-user-row');
  const uid = row.dataset.uid;
  const username = row.dataset.username;
  const confirmed = confirm(
    "Delete this member's Finac profile and free up their username?\n\n" +
    'Note: this removes their profile data from the app, but it does NOT delete ' +
    'their underlying login (email/phone/Google) — that requires a server-side ' +
    'step with the Firebase Admin SDK, which client-side code cannot perform.'
  );
  if(!confirmed) return;
  btn.disabled = true;
  btn.textContent = 'Deleting…';
  try{
    if(username) await deleteDoc(doc(db, 'usernames', username));
    await deleteDoc(doc(db, 'users', uid));
  } catch(error){
    alert('Could not delete this account: ' + error.message);
    btn.disabled = false;
    btn.textContent = 'Delete Account';
  }
});

window.addEventListener('finac-auth', (e) => {
  const user = e.detail.user;
  if(unsubscribeUserDoc){ unsubscribeUserDoc(); unsubscribeUserDoc = null; }

  if(!user){
    signedOutState.style.display = 'block';
    dashboardState.style.display = 'none';
    return;
  }

  signedOutState.style.display = 'none';
  dashboardState.style.display = 'block';

  const userRef = doc(db, 'users', user.uid);
  unsubscribeUserDoc = onSnapshot(userRef, (snap) => {
    if(snap.exists()){
      renderProfile(snap.data());
    }
    // if it doesn't exist yet, auth-widget.js is already showing the
    // "complete your profile" modal — nothing to render until that's saved.
  }, (err) => {
    console.error('Profile listener error:', err.message);
  });
});

// --- Edit profile ---
editProfileBtn.addEventListener('click', () => {
  if(!currentUserData) return;
  editFullName.value = currentUserData.fullName || '';
  editUsername.value = currentUserData.username || '';
  editPhotoFile.value = '';
  editAvatarPreview.innerHTML = currentUserData.photoURL
    ? `<img src="${currentUserData.photoURL}" alt="" />`
    : (currentUserData.fullName || '?').charAt(0).toUpperCase();
  editUsernameStatus.textContent = '';
  editUsernameStatus.className = 'username-status';
  editUsernameAvailable = true;
  editProfileError.classList.remove('show');
  editProfileModalOverlay.classList.add('open');
});
editProfileClose.addEventListener('click', () => editProfileModalOverlay.classList.remove('open'));
editProfileModalOverlay.addEventListener('click', (e) => {
  if(e.target === editProfileModalOverlay) editProfileModalOverlay.classList.remove('open');
});

editPhotoFile.addEventListener('change', () => {
  const file = editPhotoFile.files[0];
  if(file){
    const objectUrl = URL.createObjectURL(file);
    editAvatarPreview.innerHTML = `<img src="${objectUrl}" alt="" />`;
  } else {
    editAvatarPreview.innerHTML = (editFullName.value || '?').charAt(0).toUpperCase();
  }
});

editUsername.addEventListener('input', () => {
  const clean = normalizeUsername(editUsername.value);
  editUsernameStatus.textContent = '';
  editUsernameStatus.className = 'username-status';
  if(usernameCheckTimer) clearTimeout(usernameCheckTimer);

  if(currentUserData && clean === currentUserData.username){
    editUsernameAvailable = true;
    return;
  }
  editUsernameAvailable = false;
  if(clean.length < 3){
    if(editUsername.value){
      editUsernameStatus.textContent = 'At least 3 characters (letters, numbers, _).';
      editUsernameStatus.classList.add('bad');
    }
    return;
  }
  editUsernameStatus.textContent = 'Checking availability…';
  usernameCheckTimer = setTimeout(async () => {
    try{
      const snap = await getDoc(doc(db, 'usernames', clean));
      if(snap.exists()){
        editUsernameStatus.textContent = 'Username already taken.';
        editUsernameStatus.className = 'username-status bad';
        editUsernameAvailable = false;
      } else {
        editUsernameStatus.textContent = 'Username available.';
        editUsernameStatus.className = 'username-status good';
        editUsernameAvailable = true;
      }
    } catch(err){
      editUsernameStatus.textContent = 'Could not check availability.';
      editUsernameStatus.className = 'username-status bad';
    }
  }, 450);
});

editProfileForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  editProfileError.classList.remove('show');
  const user = auth.currentUser;
  if(!user || !currentUserData) return;

  const fullName = editFullName.value.trim();
  const clean = normalizeUsername(editUsername.value);
  const file = editPhotoFile.files[0];

  if(!fullName || clean.length < 3){
    editProfileError.textContent = 'Fill in your name and a valid username.';
    editProfileError.classList.add('show');
    return;
  }
  if(!editUsernameAvailable){
    editProfileError.textContent = 'Pick an available username first.';
    editProfileError.classList.add('show');
    return;
  }

  editSaveBtn.disabled = true;
  editSaveBtn.textContent = 'Saving…';
  try{
    const usernameChanged = clean !== currentUserData.username;
    if(usernameChanged){
      const takenCheck = await getDoc(doc(db, 'usernames', clean));
      if(takenCheck.exists()){
        editProfileError.textContent = 'That username was just taken — try another.';
        editProfileError.classList.add('show');
        return;
      }
      await setDoc(doc(db, 'usernames', clean), { uid: user.uid });
      // Note: the old username doc is intentionally left in place here to keep
      // this edit simple for the hackathon build — clean it up server-side later
      // (e.g. a Cloud Function) if you want old usernames freed for reuse.
    }

    let photoURL = currentUserData.photoURL || null;
    if(file){
      editSaveBtn.textContent = 'Uploading photo…';
      const fileRef = ref(storage, `profile-pictures/${user.uid}`);
      await uploadBytes(fileRef, file);
      photoURL = await getDownloadURL(fileRef);
      editSaveBtn.textContent = 'Saving…';
    }

    await setDoc(doc(db, 'users', user.uid), {
      ...currentUserData,
      fullName,
      username: clean,
      photoURL
    }, { merge: true });
    editProfileModalOverlay.classList.remove('open');
  } catch(err){
    editProfileError.textContent = err.message || 'Could not save changes.';
    editProfileError.classList.add('show');
  } finally {
    editSaveBtn.disabled = false;
    editSaveBtn.textContent = 'Save Changes';
  }
});
