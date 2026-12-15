import { db, auth, collection, query, orderBy, limitToLast, onSnapshot, addDoc, serverTimestamp, signInWithPopup, googleProvider, getDoc, doc } from '../firebase-config.js';
import { uploadMedia } from '../utils/media-upload.js';
import { isAdminUser } from '../utils/admins.js';
import { escapeHtml, safeUrl } from '../utils/escape.js';

let currentRoom = 'genel';
let unsubscribe = null;

export function initChat() {
  const chatTabs = document.getElementById('chatTabs');
  const chatForm = document.getElementById('chatForm');

  if (!chatTabs || !chatForm) return;

  chatTabs.addEventListener('click', (e) => {
    if (e.target.classList.contains('chat-tab-btn')) {
      document.querySelectorAll('.chat-tab-btn').forEach(btn => btn.classList.remove('active'));
      e.target.classList.add('active');
      const room = e.target.dataset.room;
      switchRoom(room, e.target.innerText);
    }
  });

  // Subscribe only once the chat is on screen, so visitors who never scroll
  // there do not cost up to 100 Firestore reads each.
  const openActiveRoom = () => {
    if (unsubscribe) return;
    const activeTab = chatTabs.querySelector('.chat-tab-btn.active');
    switchRoom(activeTab?.dataset.room || currentRoom, activeTab?.innerText || 'Genel');
  };
  const target = document.getElementById('chatMessages') || chatTabs;
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) { io.disconnect(); openActiveRoom(); }
    }, { rootMargin: '200px' });
    io.observe(target);
  } else {
    openActiveRoom();
  }

  chatForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('chatInput');
    const msg = input.value.trim();
    if (!msg) return;

    if (!auth.currentUser) {
      alert("Mesaj göndermek için giriş yapmalısınız.");
      return;
    }

    sendChatMessage(msg);
  });
}

export async function sendChatMessage(text, imageUrl = null) {
  if (!auth.currentUser) return;
  
  const input = document.getElementById('chatInput');
  input.value = '';
  
  try {
    await addDoc(collection(db, `chat_${currentRoom}`), {
      text: text,
      image: imageUrl,
      senderId: auth.currentUser.uid,
      senderName: auth.currentUser.displayName || "Maskeli Balo",
      senderPhoto: auth.currentUser.photoURL || "",
      timestamp: serverTimestamp()
    });
  } catch (err) {
    console.error("Mesaj gönderilemedi:", err);
  }
}

// Global Image Upload Handler for Chat
window.handleChatImage = async (event) => {
  const file = event.target.files[0];
  if (!file || !auth.currentUser) return;

  // Image uploads are admin-only (storage.rules); the check here only spares
  // other users a failing upload.
  if (!isAdminUser(auth.currentUser)) {
    alert("Resim paylaşma yetkisi sadece onaylı üyeler ve adminlere aittir.");
    return;
  }

  const statusEl = document.getElementById('chatRoomStatus');
  const originalText = statusEl.innerText;
  statusEl.innerText = "Resim yükleniyor...";

  try {
    const fileName = `chat/${currentRoom}/${Date.now()}_${file.name}`;
    const url = await uploadMedia(file, fileName);
    await sendChatMessage("", url);
  } catch (err) {
    alert("Resim yüklenemedi.");
  } finally {
    statusEl.innerText = originalText;
  }
};

export function updateChatAuthState(user) {
  const barrier = document.getElementById('chatAuthBarrier');
  if (!barrier) return;
  if (user) {
    barrier.classList.add('hidden');
  } else {
    barrier.classList.remove('hidden');
    barrier.innerHTML = `Sohbete katılmak için <button id="chatLoginBtn" style="background:transparent; border:none; color:var(--accent); font-weight:bold; cursor:pointer; font-size:1rem;">Giriş Yapmalısınız</button>`;
    
    document.getElementById('chatLoginBtn').addEventListener('click', (e) => {
      e.preventDefault();
      signInWithPopup(auth, googleProvider).catch(err => console.error(err));
    });
  }
}

function switchRoom(roomId, roomName) {
  currentRoom = roomId;
  const statusEl = document.getElementById('chatRoomStatus');
  if (statusEl) statusEl.innerText = `${roomName} Odası Canlı`;

  const messagesContainer = document.getElementById('chatMessages');
  messagesContainer.innerHTML = `<div class="chat-empty-state"><p>Yükleniyor...</p></div>`;

  if (unsubscribe) {
    unsubscribe();
  }

  const q = query(collection(db, `chat_${roomId}`), orderBy("timestamp", "asc"), limitToLast(100));
  unsubscribe = onSnapshot(q, (snapshot) => {
    if (snapshot.empty) {
      messagesContainer.innerHTML = `
        <div class="chat-empty-state">
          <i class="fas fa-comments"></i>
          <p>Burası oldukça sessiz. İlk mesajı siz atın!</p>
        </div>
      `;
      return;
    }

    let html = '';
    snapshot.forEach(doc => {
      const data = doc.data();
      const isMine = auth.currentUser && data.senderId === auth.currentUser.uid;
      const typeClass = isMine ? 'sent' : 'received';
      
      let timeString = '';
      if (data.timestamp) {
        const d = data.timestamp.toDate();
        const hours = d.getHours().toString().padStart(2, '0');
        const mins = d.getMinutes().toString().padStart(2, '0');
        timeString = `${hours}:${mins}`;
      }

      html += `
        <div class="chat-bubble ${typeClass}">
          ${!isMine ? `<div class="chat-sender">
                         ${safeUrl(data.senderPhoto) ? `<img src="${safeUrl(data.senderPhoto)}" class="chat-sender-avatar" alt="">` : `<div class="chat-sender-avatar"></div>`}
                         ${escapeHtml(data.senderName)}
                       </div>` : ''}
          <div class="chat-text">
            ${safeUrl(data.image) ? `<a href="${safeUrl(data.image)}" target="_blank" rel="noopener"><img src="${safeUrl(data.image)}" class="chat-attached-image" alt="Gönderilen görsel"></a>` : ''}
            ${escapeHtml(data.text || '')}
          </div>
          ${timeString ? `<div class="chat-time">${timeString}</div>` : ''}
        </div>
      `;
    });

    messagesContainer.innerHTML = html;
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  }, err => {
    console.error("Sohbet dinlenemedi:", err);
    messagesContainer.innerHTML = `<div class="chat-empty-state"><p>Bağlantı hatası.</p></div>`;
  });
}
