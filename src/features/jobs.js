import { db, auth, collection, query, where, orderBy, onSnapshot, addDoc, serverTimestamp } from '../firebase-config.js';


export async function initJobBoard() {
  const jobsGrid = document.getElementById('jobsGrid');
  const jobFilters = document.querySelectorAll('.job-filter-btn');
  if (!jobsGrid) return;

  let allJobs = [];
  let activeType = 'all';
  const show = () => renderJobs(activeType === 'all' ? allJobs : allJobs.filter(j => j.type === activeType));

  jobFilters.forEach(btn => {
    btn.addEventListener('click', () => {
      jobFilters.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeType = btn.dataset.type;
      show();
    });
  });

  try {
    const q = query(collection(db, "jobs"), where("status", "==", "approved"), orderBy("createdAt", "desc"));
    onSnapshot(q, (snap) => {
      allJobs = [];
      snap.forEach(doc => allJobs.push({ id: doc.id, ...doc.data() }));
      show();
    }, (error) => {
      console.error("Jobs error:", error);
      show();
    });
  } catch (error) {
    console.error("Jobs error:", error);
    show();
  }
}

export function renderJobs(jobs) {
  const jobsGrid = document.getElementById('jobsGrid');
  if (!jobsGrid) return;

  if (!jobs.length) {
    jobsGrid.innerHTML = `<div class="empty-panel wip">
      <i class="fas fa-person-digging" aria-hidden="true"></i>
      <p><strong>Bu bölüm üzerinde çalışıyoruz.</strong> İş ilanları yakında burada olacak. İlk ilanı siz verebilirsiniz — onaylandıktan sonra burada görünür.</p>
    </div>`;
    return;
  }

  jobsGrid.innerHTML = jobs.map(job => `
    <div class="job-card reveal glass-panel">
      <div class="job-badge">${job.type}</div>
      <div class="job-logo-wrapper">
        <div class="job-logo-placeholder">${(job.company || 'B').charAt(0).toUpperCase()}</div>
      </div>
      <h3 class="job-title">${job.title}</h3>
      <p class="job-company">${job.company}</p>
      <div class="job-meta">
        <span><i class="fas fa-map-marker-alt"></i> ${job.location || 'Berlin'}</span>
      </div>
      <a href="mailto:${job.contact}" class="job-apply-btn">Başvur / İletişime Geç</a>
    </div>
  `).join('');

  const reveals = jobsGrid.querySelectorAll('.reveal');
  if (window.revealObserver) {
    reveals.forEach(el => window.revealObserver.observe(el));
  } else {
    reveals.forEach(el => el.classList.add('visible'));
  }
}

window.openJobModal = () => {
  if (!auth.currentUser) {
    alert("İlan vermek için giriş yapmalısınız.");
    // openLoginModal();
    return;
  }
  
  // We have a modal #jobModal in newer version
  const modal = document.getElementById('jobModal');
  if (modal) {
    modal.classList.add('active');
  } else {
    // Old prompt method fallback
    const title = prompt("İş Başlığı (örn: Garson):");
    const company = prompt("Şirket/Mekan Adı:");
    const location = prompt("Bölge (örn: Kreuzberg):");
    const type = prompt("İş Tipi (Tam Zamanlı, Yarı Zamanlı, Minijob):", "Tam Zamanlı");
    const contact = prompt("İletişim E-postası:");

    if (title && company && contact) {
      addDoc(collection(db, "jobs"), {
        title, company, location, type, contact,
        postedBy: auth.currentUser.uid,
        status: 'pending',
        createdAt: serverTimestamp()
      }).then(() => {
        alert("İlanınız başarıyla alındı ve kontrol edildikten sonra yayına girecektir.");
      }).catch(err => console.error(err));
    }
  }
};

window.closeJobModal = () => {
  const modal = document.getElementById('jobModal');
  if (modal) modal.classList.remove('active');
};
