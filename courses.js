// courses.js — page-specific logic for courses.html
// Course *listing* is gated behind "trusted trader" status, which isn't wired
// up yet — clicking "Add a Course" always shows the gate popup. Browsing and
// enrolling stays open to everyone. The grid below is seed content so the
// page never looks empty; swap it out once real courses can be added.

const courses = [
  {
    id: 'course-priya-sip',
    title: 'Zero to SIP: Building Your First Investment Habit',
    instructor: 'Priya Sharma', username: 'priya.invests',
    level: 'Beginner', price: 'Free', lessons: 6, rating: 4.8,
    description: 'Start a systematic investment plan the right way — how much to put in, which fund types make sense, and how to stay consistent when the market gets noisy.'
  },
  {
    id: 'course-rohan-earnings',
    title: 'Reading Earnings Calls Like a Pro',
    instructor: 'Rohan Mehta', username: 'rohanm_trades',
    level: 'Intermediate', price: '₹499', lessons: 10, rating: 4.6,
    description: 'Break down a quarterly earnings call section by section — guidance, margins, management tone — so headlines stop deciding your trades for you.'
  },
  {
    id: 'course-anita-risk',
    title: 'Options Flow & Risk Management for Active Traders',
    instructor: 'Anita Rao', username: 'anita_learns',
    level: 'Advanced', price: '₹1,999', lessons: 14, rating: 4.9,
    description: 'Position sizing, hedging basics, and reading unusual options flow — built for traders who already have a strategy and want to stop blowing up their risk.'
  }
];

const levelClass = { Beginner: 'course-level-beginner', Intermediate: 'course-level-intermediate', Advanced: 'course-level-advanced' };

const courseGrid = document.getElementById('courseGrid');
const coursesCount = document.getElementById('coursesCount');
const addCourseBtn = document.getElementById('addCourseBtn');
const courseGateModalOverlay = document.getElementById('courseGateModalOverlay');
const courseGateClose = document.getElementById('courseGateClose');
const courseGateOkBtn = document.getElementById('courseGateOkBtn');

function renderCourses(){
  coursesCount.textContent = `${courses.length} course${courses.length === 1 ? '' : 's'} available`;
  courseGrid.replaceChildren(...courses.map((course) => {
    const card = document.createElement('article');
    card.className = 'course-card';
    card.innerHTML = `
      <div class="course-card-top">
        <span class="course-level ${levelClass[course.level] || ''}">${course.level}</span>
        <span class="course-price">${course.price}</span>
      </div>
      <h3></h3>
      <p class="course-desc"></p>
      <div class="course-meta">
        <span class="course-instructor"></span>
        <span class="course-lessons"></span>
        <span class="course-rating"></span>
      </div>
      <button type="button" class="btn-outline course-enroll-btn" style="width:100%; margin-top:14px;">Enroll</button>
    `;
    card.querySelector('h3').textContent = course.title;
    card.querySelector('.course-desc').textContent = course.description;
    card.querySelector('.course-instructor').textContent = `By ${course.instructor}`;
    card.querySelector('.course-lessons').textContent = `${course.lessons} lessons`;
    card.querySelector('.course-rating').textContent = `★ ${course.rating}`;
    return card;
  }));
}

function openCourseGate(){
  courseGateModalOverlay.classList.add('open');
}
function closeCourseGate(){
  courseGateModalOverlay.classList.remove('open');
}

addCourseBtn.addEventListener('click', openCourseGate);
courseGateClose.addEventListener('click', closeCourseGate);
courseGateOkBtn.addEventListener('click', closeCourseGate);
courseGateModalOverlay.addEventListener('click', (event) => {
  if(event.target === courseGateModalOverlay) closeCourseGate();
});

courseGrid.addEventListener('click', (event) => {
  if(event.target.closest('.course-enroll-btn')){
    alert('Enrollment isn\'t live yet — this is a preview of what course listings will look like.');
  }
});

renderCourses();
