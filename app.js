import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
    getAuth,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
    getFirestore,
    doc,
    collection,
    setDoc,
    getDoc,
    updateDoc,
    deleteDoc,
    collection,
    addDoc,
    query,
    orderBy,
    onSnapshot,
    serverTimestamp,
    arrayUnion,
    arrayRemove
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ১. Firebase Config
const firebaseConfig = {

  apiKey: "AIzaSyC7ZmmLeKcrYA0p9Mh6zZSBfpATPslkvJE",

  authDomain: "collage-connect-e69ac.firebaseapp.com",

  projectId: "collage-connect-e69ac",

  storageBucket: "collage-connect-e69ac.firebasestorage.app",

  messagingSenderId: "873659698519",

  appId: "1:873659698519:web:90567602804218f45b8212",

  measurementId: "G-JXSDJCMKST"

};


// ২. Cloudinary Config (ছবি ও ভিডিও আপলোডের জন্য)
const CLOUDINARY_CLOUD_NAME = "pr9aabcx";
const CLOUDINARY_UPLOAD_PRESET = "collage media";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

let currentUser = null;
let currentProfile = null;
let activeChatRoom = "global";
let unsubscribeChat = null;
let currentFeedFilter = "all";
let allLoadedPosts = [];

// স্ক্রিনশট/প্রিন্ট স্ক্রিন সতর্কতা
document.addEventListener("keyup", (e) => {
    if (e.key === "PrintScreen") {
        document.body.style.filter = "blur(18px)";
        alert("নিরাপত্তার কারণে এই ওয়েবসাইটে স্ক্রিনশট নেওয়া নিষিদ্ধ!");
        setTimeout(() => { document.body.style.filter = "none"; }, 2000);
    }
});

// মিডিয়া আপলোড ফাংশন
async function uploadMediaToCloud(file) {
    if (!file) return null;
    if (CLOUDINARY_CLOUD_NAME === "YOUR_CLOUD_NAME") {
        alert("ছবি বা ভিডিও আপলোড করতে app.js-এ তোমার Cloudinary Cloud Name এবং Preset বসাও!");
        return null;
    }
    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);

    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/auto/upload`, {
        method: "POST",
        body: formData
    });
    const data = await res.json();
    return { url: data.secure_url, type: data.resource_type };
}

// অ্যাকাউন্ট তৈরি ও লগইন
window.registerUser = async function () {
    const name = document.getElementById("reg-name").value.trim();
    const username = document.getElementById("reg-username").value.trim().toLowerCase();
    const email = document.getElementById("reg-email").value.trim();
    const password = document.getElementById("reg-password").value;

    if (!name || !username || !email || password.length < 6) {
        alert("সব ঘর পূরণ করুন এবং পাসওয়ার্ড অন্তত ৬ অক্ষরের দিন।");
        return;
    }

    try {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await setDoc(doc(db, "users", cred.user.uid), {
            uid: cred.user.uid,
            name,
            username,
            email,
            bio: "কলেজ শিক্ষার্থী",
            avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=18181B&color=fff`,
            role: "student",
            createdAt: serverTimestamp()
        });
        window.location.href = "feed.html";
    } catch (err) {
        alert("রেজিস্ট্রেশন ব্যর্থ হয়েছে: " + err.message);
    }
};

window.loginUser = async function () {
    const email = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-password").value;
    try {
        await signInWithEmailAndPassword(auth, email, password);
        window.location.href = "feed.html";
    } catch (err) {
        alert("ইমেইল বা পাসওয়ার্ড ভুল হয়েছে।");
    }
};

window.logoutUser = async function () {
    await signOut(auth);
    window.location.href = "index.html";
};

// অথেনটিকেশন চেক
onAuthStateChanged(auth, async (user) => {
    const isFeed = window.location.pathname.endsWith("feed.html");
    if (user) {
        currentUser = user;
        const snap = await getDoc(doc(db, "users", user.uid));
        currentProfile = snap.exists() ? snap.data() : { uid: user.uid, name: user.email, role: "student" };

        if (isFeed) {
            renderSidebarProfile();
            if (currentProfile.role === "owner") {
                document.getElementById("admin-notice-panel").classList.remove("hidden");
            }
            listenNotices();
            listenPosts();
            listenMembers();
            listenNotifications();
            switchChatTarget("global", "কমিউনিটি গ্রুপ চ্যাট");
        }
    } else if (isFeed) {
        window.location.href = "index.html";
    }
});

function renderSidebarProfile() {
    document.getElementById("sidebar-name").textContent = currentProfile.name || "User";
    document.getElementById("sidebar-username").textContent = "@" + (currentProfile.username || "member");
    document.getElementById("sidebar-role-badge").textContent = currentProfile.role || "student";
    document.getElementById("sidebar-bio").textContent = currentProfile.bio || "";
    if (currentProfile.avatar) {
        document.getElementById("sidebar-avatar").src = currentProfile.avatar;
    }
}
//sojalsojalsojalsojal//
const messageText = messageInput.value.trim();
if (!messageText || !auth.currentUser) return;

await addDoc(collection(db, "global_chat"), {
  text: messageText,
  senderId: auth.currentUser.uid,
  senderName: currentUserData?.name || auth.currentUser.displayName || auth.currentUser.email || "Member",
  createdAt: serverTimestamp()
});

messageInput.value = "";
const chatMessagesContainer = document.getElementById("global-chat-messages");

function listenGlobalChat() {
  if (!chatMessagesContainer) return;

  const q = query(
    collection(db, "global_chat"),
    orderBy("createdAt", "asc")
  );

  onSnapshot(q, (snapshot) => {
    chatMessagesContainer.innerHTML = "";

    snapshot.forEach((docSnap) => {
      const msg = docSnap.data();
      const text = msg.text ?? msg.message ?? "";
      const senderName = msg.senderName || "Member";
      const isMine = auth.currentUser && msg.senderId === auth.currentUser.uid;

      const msgDiv = document.createElement("div");
      msgDiv.className = isMine ? "chat-msg mine" : "chat-msg other";
      msgDiv.innerHTML = `
        <div class="chat-sender">${senderName}</div>
        <div class="chat-text">${text}</div>
      `;

      chatMessagesContainer.appendChild(msgDiv);
    });

    chatMessagesContainer.scrollTop = chatMessagesContainer.scrollHeight;
  });
}

listenGlobalChat();

// প্রোফাইল এডিট
window.toggleProfileModal = function () {
    const modal = document.getElementById("profile-modal");
    modal.classList.toggle("hidden");
    document.getElementById("edit-name").value = currentProfile.name || "";
    document.getElementById("edit-bio").value = currentProfile.bio || "";
};

window.saveProfileChanges = async function () {
    const newName = document.getElementById("edit-name").value.trim();
    const newBio = document.getElementById("edit-bio").value.trim();
    const file = document.getElementById("edit-avatar-file").files[0];

    const updates = {};
    if (newName) updates.name = newName;
    if (newBio) updates.bio = newBio;

    if (file) {
        const uploaded = await uploadMediaToCloud(file);
        if (uploaded) updates.avatar = uploaded.url;
    }

    await updateDoc(doc(db, "users", currentUser.uid), updates);
    currentProfile = { ...currentProfile, ...updates };
    renderSidebarProfile();
    toggleProfileModal();
    alert("প্রোফাইল আপডেট হয়েছে!");
};

// অফিসিয়াল নোটিশ বোর্ড (শুধুমাত্র Owner প্রকাশ, এডিট ও ডিলিট করতে পারবে)
window.publishNotice = async function () {
    if (currentProfile.role !== "owner") return;
    const input = document.getElementById("notice-input");
    const text = input.value.trim();
    if (!text) return;

    await addDoc(collection(db, "notices"), {
        text,
        author: currentProfile.name,
        createdAt: serverTimestamp()
    });
    await pushNotification(`নতুন নোটিশ: ${text.slice(0, 40)}`);
    input.value = "";
};

window.editNotice = async function (id, oldText) {
    if (currentProfile.role !== "owner") return;
    const updated = prompt("নোটিশটি এডিট করুন:", oldText);
    if (updated && updated.trim()) {
        await updateDoc(doc(db, "notices", id), { text: updated.trim() });
    }
};

window.deleteNotice = async function (id) {
    if (currentProfile.role !== "owner") return;
    if (confirm("নোটিশটি মুছে ফেলবেন?")) {
        await deleteDoc(doc(db, "notices", id));
    }
};

function listenNotices() {
    const q = query(collection(db, "notices"), orderBy("createdAt", "desc"));
    onSnapshot(q, (snap) => {
        const list = document.getElementById("notice-list");
        if (snap.empty) {
            list.innerHTML = `<p style="font-size:13px; color:var(--text-muted);">এখনো কোনো নোটিশ দেওয়া হয়নি।</p>`;
            return;
        }
        list.innerHTML = "";
        const isOwner = currentProfile.role === "owner";
        snap.forEach((d) => {
            const data = d.data();
            const row = document.createElement("div");
            row.className = "notice-row";
            row.innerHTML = `
                <div>
                    <div style="font-size:14px; font-weight:600; color:var(--text-dark);">${data.text}</div>
                    <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">প্রকাশক: ${data.author}</div>
                </div>
                ${isOwner ? `
                <div style="display:flex; gap:6px; flex-shrink:0;">
                    <button class="btn-sub" style="padding:4px 9px; font-size:11.5px;" onclick="editNotice('${d.id}', '${data.text.replace(/'/g, "\\'")}')">এডিট</button>
                    <button class="btn-sub" style="padding:4px 9px; font-size:11.5px; color:var(--danger-text);" onclick="deleteNotice('${d.id}')">ডিলিট</button>
                </div>` : ""}
            `;
            list.appendChild(row);
        });
    });
}

// পোস্ট তৈরি ও ফিল্টারিং
window.previewMediaName = function () {
    const file = document.getElementById("post-media-file").files[0];
    document.getElementById("selected-media-name").textContent = file ? file.name : "";
};

window.createPost = async function () {
    const text = document.getElementById("post-text").value.trim();
    const file = document.getElementById("post-media-file").files[0];
    if (!text && !file) return;

    const btn = document.getElementById("post-submit-btn");
    btn.disabled = true;
    btn.textContent = "পোস্ট হচ্ছে...";

    let media = null;
    if (file) {
        media = await uploadMediaToCloud(file);
    }

    await addDoc(collection(db, "posts"), {
        content: text,
        mediaUrl: media ? media.url : null,
        mediaType: media ? media.type : null,
        authorId: currentUser.uid,
        authorName: currentProfile.name,
        authorAvatar: currentProfile.avatar || "",
        likes: [],
        comments: [],
        createdAt: serverTimestamp()
    });

    await pushNotification(`${currentProfile.name} নতুন একটি পোস্ট করেছেন।`);

    document.getElementById("post-text").value = "";
    document.getElementById("post-media-file").value = "";
    document.getElementById("selected-media-name").textContent = "";
    btn.disabled = false;
    btn.textContent = "পোস্ট করুন";
};

window.setFeedFilter = function (mode) {
    currentFeedFilter = mode;
    document.getElementById("chip-all").classList.toggle("active", mode === "all");
    document.getElementById("chip-media").classList.toggle("active", mode === "media");
    document.getElementById("side-all").classList.toggle("active", mode === "all");
    document.getElementById("side-media").classList.toggle("active", mode === "media");
    renderPostsFeed();
};

function listenPosts() {
    const q = query(collection(db, "posts"), orderBy("createdAt", "desc"));
    onSnapshot(q, (snap) => {
        allLoadedPosts = [];
        snap.forEach((docSnap) => {
            allLoadedPosts.push({ id: docSnap.id, ...docSnap.data() });
        });
        renderPostsFeed();
    });
}

function renderPostsFeed() {
    const feed = document.getElementById("feed-list");
    feed.innerHTML = "";

    const filtered = currentFeedFilter === "media"
        ? allLoadedPosts.filter(p => Boolean(p.mediaUrl))
        : allLoadedPosts;

    if (filtered.length === 0) {
        feed.innerHTML = `<div class="panel" style="text-align:center; color:var(--text-muted); font-size:13.5px;">দেখানোর মতো কোনো পোস্ট নেই।</div>`;
        return;
    }

    filtered.forEach((p) => {
        const likes = p.likes || [];
        const comments = p.comments || [];
        const isLiked = likes.includes(currentUser.uid);
        const canDelete = p.authorId === currentUser.uid || currentProfile.role === "owner";

        let mediaHTML = "";
        if (p.mediaUrl) {
            mediaHTML = p.mediaType === "video"
                ? `<video src="${p.mediaUrl}" controls class="post-media-box"></video>`
                : `<img src="${p.mediaUrl}" class="post-media-box" alt="Post media">`;
        }

        const commentsHTML = comments.map(c =>
            `<div class="comment-bubble"><strong>${c.user}:</strong> ${c.text}</div>`
        ).join("");

        const card = document.createElement("article");
        card.className = "post-card";
        card.innerHTML = `
            <div class="post-top">
                <div class="post-author-box">
                    <img class="avatar-sm" src="${p.authorAvatar || 'https://ui-avatars.com/api/?name=' + encodeURIComponent(p.authorName)}" alt="">
                    <div>
                        <div style="font-size:14.5px; font-weight:700;">${p.authorName}</div>
                        <div style="font-size:11.5px; color:var(--text-muted);">কলেজ কমিউনিটি</div>
                    </div>
                </div>
                ${canDelete ? `<button class="btn-sub" style="padding:4px 9px; font-size:11.5px; color:var(--danger-text);" onclick="deletePost('${p.id}')">ডিলিট</button>` : ""}
            </div>
            <p style="font-size:14.5px; line-height:1.55; color:var(--text-body); white-space:pre-line;">${p.content || ""}</p>
            ${mediaHTML}
            <div class="post-stats-bar">
                <span>${likes.length} লাইক</span>
                <span>${comments.length} কমেন্ট</span>
            </div>
            <div class="post-action-row">
                <button class="post-action-btn ${isLiked ? 'active-like' : ''}" onclick="toggleLike('${p.id}', ${isLiked})">
                    ${isLiked ? 'লাইক দিয়েছেন' : 'লাইক'}
                </button>
                <button class="post-action-btn" onclick="document.getElementById('c-input-${p.id}').focus()">
                    কমেন্ট
                </button>
            </div>
            <div class="comments-wrap">
                ${commentsHTML}
                <div style="display:flex; gap:8px; margin-top:6px;">
                    <input type="text" id="c-input-${p.id}" style="margin-bottom:0; padding:8px 11px;" placeholder="কমেন্ট লিখুন..." onkeypress="if(event.key==='Enter') addComment('${p.id}')">
                    <button class="btn-sub" onclick="addComment('${p.id}')">পাঠান</button>
                </div>
            </div>
        `;
        feed.appendChild(card);
    });
}

window.toggleLike = async function (postId, isLiked) {
    await updateDoc(doc(db, "posts", postId), {
        likes: isLiked ? arrayRemove(currentUser.uid) : arrayUnion(currentUser.uid)
    });
};

window.addComment = async function (postId) {
    const input = document.getElementById(`c-input-${postId}`);
    const text = input.value.trim();
    if (!text) return;

    await updateDoc(doc(db, "posts", postId), {
        comments: arrayUnion({ user: currentProfile.name, text })
    });
    input.value = "";
};

window.deletePost = async function (postId) {
    if (confirm("পোস্টটি ডিলিট করতে চান?")) {
        await deleteDoc(doc(db, "posts", postId));
    }
};

// মেম্বার লিস্ট ও চ্যাট
function listenMembers() {
    onSnapshot(collection(db, "users"), (snap) => {
        const list = document.getElementById("members-list");
        list.innerHTML = "";
        snap.forEach((d) => {
            const u = d.data();
            if (u.uid === currentUser.uid) return;
            const roomId = [currentUser.uid, u.uid].sort().join("_");
            const item = document.createElement("div");
            item.className = "member-item";
            item.onclick = () => switchChatTarget(roomId, u.name);
            item.innerHTML = `
                <div style="display:flex; align-items:center; gap:9px;">
                    <img class="avatar-sm" src="${u.avatar || 'https://ui-avatars.com/api/?name=' + encodeURIComponent(u.name)}" alt="">
                    <div>
                        <div style="font-size:13.5px; font-weight:600;">${u.name}</div>
                        <div style="font-size:11px; color:var(--text-muted);">@${u.username || 'member'}</div>
                    </div>
                </div>
                <span class="online-dot" title="সক্রিয়"></span>
            `;
            list.appendChild(item);
        });
    });
}

window.switchChatTarget = function (roomId, title) {
    activeChatRoom = roomId;
    document.getElementById("chat-header-title").textContent = title;
    if (unsubscribeChat) unsubscribeChat();

    const q = query(collection(db, "chats", roomId, "messages"), orderBy("createdAt", "asc"));
    unsubscribeChat = onSnapshot(q, (snap) => {
        const win = document.getElementById("chat-messages");
        win.innerHTML = "";
        snap.forEach((d) => {
            const m = d.data();
            const isMine = m.senderId === currentUser.uid;
            const div = document.createElement("div");
            div.className = `bubble ${isMine ? "mine" : "theirs"}`;
            div.innerHTML = `${!isMine ? `<div style="font-size:10.5px; color:var(--text-muted); margin-bottom:2px;">${m.senderName}</div>` : ""}${m.text}`;
            win.appendChild(div);
        });
        win.scrollTop = win.scrollHeight;
    });
};

window.sendMessage = async function () {
    const input = document.getElementById("chat-input");
    const text = input.value.trim();
    if (!text) return;

    await addDoc(collection(db, "chats", activeChatRoom, "messages"), {
        text,
        senderId: currentUser.uid,
        senderName: currentProfile.name,
        createdAt: serverTimestamp()
    });
    input.value = "";
};

// নোটিফিকেশন ও টপ ট্যাব নেভিগেশন
async function pushNotification(message) {
    await addDoc(collection(db, "notifications"), {
        message,
        createdAt: serverTimestamp()
    });
}

function listenNotifications() {
    const q = query(collection(db, "notifications"), orderBy("createdAt", "desc"));
    onSnapshot(q, (snap) => {
        const badge = document.getElementById("notif-badge");
        const list = document.getElementById("notif-list");
        if (snap.empty) return;

        badge.textContent = snap.size > 9 ? "9+" : snap.size;
        badge.classList.remove("hidden");
        list.innerHTML = "";
        snap.forEach((d) => {
            const p = document.createElement("p");
            p.style.padding = "8px 0";
            p.style.borderBottom = "1px solid var(--border-line)";
            p.textContent = d.data().message;
            list.appendChild(p);
        });
    });
}

window.toggleNotifications = function () {
    document.getElementById("notif-dropdown").classList.toggle("hidden");
    document.getElementById("notif-badge").classList.add("hidden");
};

window.focusSection = function (sectionName) {
    document.querySelectorAll(".top-tab").forEach(btn => btn.classList.remove("active"));
    if (sectionName === "feed") {
        document.getElementById("tab-feed").classList.add("active");
        window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (sectionName === "notices") {
        document.getElementById("tab-notices").classList.add("active");
        document.getElementById("notice-section").scrollIntoView({ behavior: "smooth" });
    } else if (sectionName === "chat") {
        document.getElementById("tab-chat").classList.add("active");
        document.getElementById("chat-section").scrollIntoView({ behavior: "smooth" });
    }
};
