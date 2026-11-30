import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
    getAuth,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
    initializeFirestore,
    doc,
    collection,
    setDoc,
    getDoc,
    updateDoc,
    deleteDoc,
    addDoc,
    query,
    orderBy,
    limit,
    onSnapshot,
    serverTimestamp,
    arrayUnion,
    arrayRemove
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

/* ============================================================
   কনফিগ
   ============================================================ */
const firebaseConfig = {
    apiKey: "AIzaSyC7ZmmLeKcrYA0p9Mh6zZSBfpATPslkvJE",
    authDomain: "collage-connect-e69ac.firebaseapp.com",
    projectId: "collage-connect-e69ac",
    storageBucket: "collage-connect-e69ac.firebasestorage.app",
    messagingSenderId: "873659698519",
    appId: "1:873659698519:web:90567602804218f45b8212",
    measurementId: "G-JXSDJCMKST"
};

// Cloudinary (ছবি ও ভিডিও আপলোড)
const CLOUDINARY_CLOUD_NAME = "pr9aabcx";
const CLOUDINARY_UPLOAD_PRESET = "collage media";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

// গুরুত্বপূর্ণ: Long-polling চালু। অনেক মোবাইল ডাটা/ISP-তে Firestore-এর
// স্ট্রিমিং কানেকশন আটকে যায়, তখন মেসেজ শুধু নিজের স্ক্রিনে থাকে, অন্যের কাছে যায় না।
const db = initializeFirestore(app, { experimentalForceLongPolling: true });

/* ============================================================
   স্টেট ও হেল্পার
   ============================================================ */
let currentUser = null;
let currentProfile = null;
let activeChatRoom = "global";
let unsubscribeChat = null;
let connTimer = null;
let currentFeedFilter = "all";
let allLoadedPosts = [];
let noticesCache = {};
let registering = false;
let feedStarted = false;
let notifOpen = false;

const $ = (id) => document.getElementById(id);
const isMobile = () => window.matchMedia("(max-width: 900px)").matches;
const isFeedPage = () => !!$("feed-list");
const isAuthPage = () => !!$("login-box");

const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));

const avatarFor = (name, url) =>
    url || `https://ui-avatars.com/api/?name=${encodeURIComponent(name || "U")}&background=0A66C2&color=fff`;

function fmtTime(ts) {
    try {
        const d = ts && ts.toDate ? ts.toDate() : null;
        if (!d) return "এইমাত্র";
        return d.toLocaleString("bn-BD", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    } catch { return ""; }
}
const tsMillis = (ts) => (ts && ts.toMillis ? ts.toMillis() : Date.now());

/* ============================================================
   স্ক্রিনশট সতর্কতা
   ============================================================ */
document.addEventListener("keyup", (e) => {
    if (e.key === "PrintScreen") {
        document.body.style.filter = "blur(18px)";
        alert("নিরাপত্তার কারণে এই ওয়েবসাইটে স্ক্রিনশট নেওয়া নিষিদ্ধ!");
        setTimeout(() => { document.body.style.filter = "none"; }, 2000);
    }
});

/* ============================================================
   মিডিয়া আপলোড (Cloudinary)
   ============================================================ */
async function uploadMediaToCloud(file) {
    if (!file) return null;
    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);

    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/auto/upload`, {
        method: "POST",
        body: formData
    });
    const data = await res.json();
    if (!res.ok || !data.secure_url) {
        throw new Error((data.error && data.error.message) || "আপলোড ব্যর্থ হয়েছে");
    }
    return { url: data.secure_url, type: data.resource_type };
}

/* ============================================================
   অথ: রেজিস্ট্রেশন, লগইন, লগআউট
   ============================================================ */
window.registerUser = async function () {
    const name = $("reg-name").value.trim();
    const username = $("reg-username").value.trim().toLowerCase();
    const email = $("reg-email").value.trim();
    const password = $("reg-password").value;

    if (!name || !username || !email || password.length < 6) {
        alert("সব ঘর পূরণ করুন এবং পাসওয়ার্ড অন্তত ৬ অক্ষরের দিন।");
        return;
    }

    const btn = $("reg-btn");
    if (btn) btn.disabled = true;
    registering = true;
    try {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await setDoc(doc(db, "users", cred.user.uid), {
            uid: cred.user.uid,
            name,
            username,
            email,
            bio: "কলেজ শিক্ষার্থী",
            avatar: avatarFor(name),
            role: "student",
            createdAt: serverTimestamp()
        });
        window.location.href = "feed.html";
    } catch (err) {
        registering = false;
        if (btn) btn.disabled = false;
        alert("রেজিস্ট্রেশন ব্যর্থ হয়েছে: " + err.message);
    }
};

window.loginUser = async function () {
    const email = $("login-email").value.trim();
    const password = $("login-password").value;
    if (!email || !password) { alert("ইমেইল ও পাসওয়ার্ড দিন।"); return; }

    const btn = $("login-btn");
    if (btn) btn.disabled = true;
    try {
        await signInWithEmailAndPassword(auth, email, password);
        window.location.href = "feed.html";
    } catch (err) {
        if (btn) btn.disabled = false;
        alert("ইমেইল বা পাসওয়ার্ড ভুল হয়েছে।");
    }
};

window.logoutUser = async function () {
    await signOut(auth);
    window.location.href = "index.html";
};

["login-email", "login-password"].forEach((id) => {
    const el = $(id);
    if (el) el.addEventListener("keydown", (e) => { if (e.key === "Enter") window.loginUser(); });
});
["reg-name", "reg-username", "reg-email", "reg-password"].forEach((id) => {
    const el = $(id);
    if (el) el.addEventListener("keydown", (e) => { if (e.key === "Enter") window.registerUser(); });
});

/* ============================================================
   অথেনটিকেশন চেক
   ============================================================ */
onAuthStateChanged(auth, async (user) => {
    if (user) {
        currentUser = user;

        if (isAuthPage()) {
            if (!registering) window.location.replace("feed.html");
            return;
        }
        if (!isFeedPage() || feedStarted) return;
        feedStarted = true;

        try {
            const ref = doc(db, "users", user.uid);
            const snap = await getDoc(ref);
            if (snap.exists()) {
                currentProfile = snap.data();
            } else {
                const base = (user.email || "member").split("@")[0];
                currentProfile = {
                    uid: user.uid,
                    name: base,
                    username: base.toLowerCase(),
                    email: user.email || "",
                    bio: "কলেজ শিক্ষার্থী",
                    avatar: avatarFor(base),
                    role: "student",
                    createdAt: serverTimestamp()
                };
                await setDoc(ref, currentProfile);
            }
        } catch (err) {
            console.error("Profile load error:", err);
            currentProfile = { uid: user.uid, name: user.email || "User", role: "student" };
        }

        renderSidebarProfile();
        if (currentProfile.role === "owner") {
            const p = $("admin-notice-panel");
            if (p) p.classList.remove("hidden");
        }
        listenNotices();
        listenPosts();
        listenMembers();
        listenNotifications();
        switchChatTarget("global", "কমিউনিটি গ্রুপ চ্যাট");
    } else if (isFeedPage()) {
        window.location.replace("index.html");
    }
});

function renderSidebarProfile() {
    const p = currentProfile || {};
    if ($("sidebar-name")) $("sidebar-name").textContent = p.name || "User";
    if ($("sidebar-username")) $("sidebar-username").textContent = "@" + (p.username || "member");
    if ($("sidebar-role-badge")) $("sidebar-role-badge").textContent = p.role || "student";
    if ($("sidebar-bio")) $("sidebar-bio").textContent = p.bio || "";
    if ($("sidebar-avatar")) $("sidebar-avatar").src = avatarFor(p.name, p.avatar);
}

/* ============================================================
   প্রোফাইল এডিট
   ============================================================ */
window.toggleProfileModal = function () {
    const modal = $("profile-modal");
    if (!modal) return;
    modal.classList.toggle("hidden");
    if ($("edit-name")) $("edit-name").value = (currentProfile && currentProfile.name) || "";
    if ($("edit-bio")) $("edit-bio").value = (currentProfile && currentProfile.bio) || "";
};

window.saveProfileChanges = async function () {
    const newName = $("edit-name").value.trim();
    const newBio = $("edit-bio").value.trim();
    const fileInput = $("edit-avatar-file");
    const file = fileInput && fileInput.files[0];
    const btn = $("save-profile-btn");

    if (btn) btn.disabled = true;
    try {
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
        if (fileInput) fileInput.value = "";
        window.toggleProfileModal();
        alert("প্রোফাইল আপডেট হয়েছে!");
    } catch (err) {
        console.error("Profile update error:", err);
        alert("প্রোফাইল আপডেট করা যায়নি: " + err.message);
    } finally {
        if (btn) btn.disabled = false;
    }
};

/* ============================================================
   নোটিশ বোর্ড (শুধু Owner)
   ============================================================ */
window.publishNotice = async function () {
    if (!currentUser) { alert("আগে লগইন করুন।"); return; }
    if (!currentProfile || currentProfile.role !== "owner") {
        alert("শুধুমাত্র Owner অ্যাকাউন্ট থেকেই অফিসিয়াল নোটিশ প্রকাশ করা যাবে।");
        return;
    }
    const input = $("notice-input");
    if (!input) return;
    const text = input.value.trim();
    if (!text) { alert("আগে নোটিশের লেখা লিখুন।"); return; }

    try {
        await addDoc(collection(db, "notices"), {
            text,
            author: currentProfile.name || currentUser.email || "Owner",
            createdAt: serverTimestamp()
        });
        try { await pushNotification(`নতুন নোটিশ: ${text.slice(0, 40)}`); }
        catch (e) { console.warn("Notification push warning:", e); }
        input.value = "";
        alert("নোটিশ সফলভাবে প্রকাশ হয়েছে!");
    } catch (err) {
        console.error("Publish notice error:", err);
        alert("নোটিশ প্রকাশ করা যায়নি: " + err.message);
    }
};

window.editNotice = async function (id) {
    if (!currentProfile || currentProfile.role !== "owner") return;
    const updated = prompt("নোটিশটি এডিট করুন:", noticesCache[id] || "");
    if (updated && updated.trim()) {
        try { await updateDoc(doc(db, "notices", id), { text: updated.trim() }); }
        catch (err) { alert("এডিট করা যায়নি: " + err.message); }
    }
};

window.deleteNotice = async function (id) {
    if (!currentProfile || currentProfile.role !== "owner") return;
    if (confirm("নোটিশটি মুছে ফেলবেন?")) {
        try { await deleteDoc(doc(db, "notices", id)); }
        catch (err) { alert("ডিলিট করা যায়নি: " + err.message); }
    }
};

function listenNotices() {
    const q = query(collection(db, "notices"), orderBy("createdAt", "desc"), limit(30));
    onSnapshot(q, (snap) => {
        const list = $("notice-list");
        if (!list) return;
        noticesCache = {};
        if (snap.empty) {
            list.innerHTML = `<div class="empty-state">এখনো কোনো নোটিশ দেওয়া হয়নি।</div>`;
            return;
        }
        list.innerHTML = "";
        const isOwner = currentProfile && currentProfile.role === "owner";
        snap.forEach((d) => {
            const data = d.data();
            noticesCache[d.id] = data.text || "";
            const row = document.createElement("div");
            row.className = "notice-row";
            row.innerHTML = `
                <div>
                    <div class="notice-text">${esc(data.text)}</div>
                    <div class="notice-meta">প্রকাশক: ${esc(data.author)} • ${fmtTime(data.createdAt)}</div>
                </div>
                ${isOwner ? `
                <div class="notice-actions">
                    <button class="btn-sub small" onclick="editNotice('${d.id}')">এডিট</button>
                    <button class="btn-sub small btn-danger" onclick="deleteNotice('${d.id}')">ডিলিট</button>
                </div>` : ""}
            `;
            list.appendChild(row);
        });
    }, (err) => {
        console.error("Notice listener error:", err);
        const list = $("notice-list");
        if (list) list.innerHTML = `<div class="empty-state">নোটিশ লোড করা যায়নি (Firestore Rules চেক করুন)।</div>`;
    });
}

/* ============================================================
   পোস্ট
   ============================================================ */
window.previewMediaName = function () {
    const f = $("post-media-file").files[0];
    $("selected-media-name").textContent = f ? f.name : "";
};

window.createPost = async function () {
    const textEl = $("post-text");
    const fileEl = $("post-media-file");
    const text = textEl.value.trim();
    const file = fileEl.files[0];
    if (!text && !file) return;

    const btn = $("post-submit-btn");
    btn.disabled = true;
    btn.textContent = "পোস্ট হচ্ছে...";

    try {
        let media = null;
        if (file) media = await uploadMediaToCloud(file);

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

        try { await pushNotification(`${currentProfile.name} নতুন একটি পোস্ট করেছেন।`); }
        catch (e) { console.warn("Notification push warning:", e); }

        textEl.value = "";
        fileEl.value = "";
        $("selected-media-name").textContent = "";
    } catch (err) {
        console.error("Create post error:", err);
        alert("পোস্ট করা যায়নি: " + err.message);
    } finally {
        btn.disabled = false;
        btn.textContent = "পোস্ট করুন";
    }
};

window.setFeedFilter = function (mode) {
    currentFeedFilter = mode;
    [["chip-all", "all"], ["chip-media", "media"], ["side-all", "all"], ["side-media", "media"]].forEach(([id, m]) => {
        const el = $(id);
        if (el) el.classList.toggle("active", mode === m);
    });
    renderPostsFeed();
    if (isMobile()) window.focusSection("feed");
};

function listenPosts() {
    const q = query(collection(db, "posts"), orderBy("createdAt", "desc"), limit(100));
    onSnapshot(q, (snap) => {
        allLoadedPosts = [];
        snap.forEach((d) => allLoadedPosts.push({ id: d.id, ...d.data() }));
        renderPostsFeed();
    }, (err) => {
        console.error("Posts listener error:", err);
        const feed = $("feed-list");
        if (feed) feed.innerHTML = `<div class="panel"><div class="empty-state">পোস্ট লোড করা যায়নি (Firestore Rules চেক করুন)।</div></div>`;
    });
}

function renderPostsFeed() {
    const feed = $("feed-list");
    if (!feed) return;

    // কমেন্টের অসমাপ্ত লেখা রি-রেন্ডারে হারিয়ে যাওয়া ঠেকানো
    const drafts = {};
    let focusedId = null;
    feed.querySelectorAll(".comment-input").forEach((i) => {
        if (i.value) drafts[i.id] = i.value;
        if (document.activeElement === i) focusedId = i.id;
    });

    feed.innerHTML = "";

    const filtered = currentFeedFilter === "media"
        ? allLoadedPosts.filter((p) => Boolean(p.mediaUrl))
        : allLoadedPosts;

    if (filtered.length === 0) {
        feed.innerHTML = `<div class="panel"><div class="empty-state">দেখানোর মতো কোনো পোস্ট নেই।</div></div>`;
        return;
    }

    filtered.forEach((p) => {
        const likes = p.likes || [];
        const comments = p.comments || [];
        const isLiked = currentUser && likes.includes(currentUser.uid);
        const canDelete = currentUser && (p.authorId === currentUser.uid || (currentProfile && currentProfile.role === "owner"));

        let mediaHTML = "";
        if (p.mediaUrl) {
            mediaHTML = p.mediaType === "video"
                ? `<video src="${esc(p.mediaUrl)}" controls playsinline preload="metadata" class="post-media-box"></video>`
                : `<img src="${esc(p.mediaUrl)}" class="post-media-box" alt="Post media" loading="lazy">`;
        }

        const commentsHTML = comments.map((c) =>
            `<div class="comment-bubble"><strong>${esc(c.user)}:</strong> ${esc(c.text)}</div>`
        ).join("");

        const card = document.createElement("article");
        card.className = "post-card";
        card.innerHTML = `
            <div class="post-top">
                <div class="post-author-box">
                    <img class="avatar-sm" src="${esc(avatarFor(p.authorName, p.authorAvatar))}" alt="">
                    <div>
                        <div class="post-name">${esc(p.authorName)}</div>
                        <div class="post-meta">${fmtTime(p.createdAt)}</div>
                    </div>
                </div>
                ${canDelete ? `<button class="btn-sub small btn-danger" onclick="deletePost('${p.id}')">ডিলিট</button>` : ""}
            </div>
            ${p.content ? `<p class="post-content">${esc(p.content)}</p>` : ""}
            ${mediaHTML}
            <div class="post-stats-bar">
                <span>${likes.length} লাইক</span>
                <span>${comments.length} কমেন্ট</span>
            </div>
            <div class="post-action-row">
                <button class="post-action-btn ${isLiked ? "active-like" : ""}" onclick="toggleLike('${p.id}', ${isLiked ? "true" : "false"})">
                    ${isLiked ? "লাইক দিয়েছেন" : "লাইক"}
                </button>
                <button class="post-action-btn" onclick="document.getElementById('c-input-${p.id}').focus()">কমেন্ট</button>
            </div>
            <div class="comments-wrap">
                ${commentsHTML}
                <div class="comment-form">
                    <input type="text" class="comment-input" id="c-input-${p.id}" placeholder="কমেন্ট লিখুন..." onkeydown="if(event.key==='Enter') addComment('${p.id}')">
                    <button class="btn-sub" onclick="addComment('${p.id}')">পাঠান</button>
                </div>
            </div>
        `;
        feed.appendChild(card);
    });

    Object.keys(drafts).forEach((id) => { const el = $(id); if (el) el.value = drafts[id]; });
    if (focusedId && $(focusedId)) $(focusedId).focus();
}

window.toggleLike = async function (postId, isLiked) {
    if (!currentUser) return;
    try {
        await updateDoc(doc(db, "posts", postId), {
            likes: isLiked ? arrayRemove(currentUser.uid) : arrayUnion(currentUser.uid)
        });
    } catch (err) { console.error("Like error:", err); }
};

window.addComment = async function (postId) {
    if (!currentUser) return;
    const input = $(`c-input-${postId}`);
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    try {
        await updateDoc(doc(db, "posts", postId), {
            comments: arrayUnion({ user: currentProfile.name, text, t: Date.now() })
        });
    } catch (err) {
        console.error("Comment error:", err);
        alert("কমেন্ট করা যায়নি: " + err.message);
    }
};

window.deletePost = async function (postId) {
    if (confirm("পোস্টটি ডিলিট করতে চান?")) {
        try { await deleteDoc(doc(db, "posts", postId)); }
        catch (err) { alert("ডিলিট করা যায়নি: " + err.message); }
    }
};

/* ============================================================
   মেম্বার লিস্ট
   ============================================================ */
function listenMembers() {
    onSnapshot(collection(db, "users"), (snap) => {
        const list = $("members-list");
        if (!list || !currentUser) return;
        list.innerHTML = "";

        const users = [];
        snap.forEach((d) => users.push(d.data()));
        users.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));

        let count = 0;
        users.forEach((u) => {
            if (!u.uid || u.uid === currentUser.uid) return;
            count++;
            const roomId = [currentUser.uid, u.uid].sort().join("_");
            const item = document.createElement("div");
            item.className = "member-item" + (roomId === activeChatRoom ? " selected" : "");
            item.dataset.room = roomId;
            item.addEventListener("click", () => switchChatTarget(roomId, u.name));
            item.innerHTML = `
                <div class="member-info">
                    <img class="avatar-sm" src="${esc(avatarFor(u.name, u.avatar))}" alt="">
                    <div>
                        <div class="member-name">${esc(u.name)}</div>
                        <div class="member-user">@${esc(u.username || "member")}</div>
                    </div>
                </div>
                <span class="online-dot"></span>
            `;
            list.appendChild(item);
        });

        if (count === 0) list.innerHTML = `<div class="empty-state">আর কোনো সদস্য নেই।</div>`;
    }, (err) => {
        console.error("Members listener error:", err);
        const list = $("members-list");
        if (list) list.innerHTML = `<div class="empty-state">সদস্য তালিকা লোড করা যায়নি (Firestore Rules চেক করুন)।</div>`;
    });
}

/* ============================================================
   রিয়েলটাইম চ্যাট
   ============================================================ */
function setChatStatus(text, kind) {
    const el = $("chat-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "chat-status" + (text ? " " + kind : "");
}

window.switchChatTarget = function (roomId, title) {
    if (!roomId || !currentUser) return;

    activeChatRoom = roomId;
    if ($("chat-header-title")) $("chat-header-title").textContent = title || "চ্যাট";

    document.querySelectorAll(".member-item").forEach((el) => {
        el.classList.toggle("selected", el.dataset.room === roomId);
    });

    if (unsubscribeChat) { unsubscribeChat(); unsubscribeChat = null; }
    clearTimeout(connTimer);

    const win = $("chat-messages");
    if (win) win.innerHTML = `<div class="empty-state">মেসেজ লোড হচ্ছে...</div>`;

    let serverOk = false;
    setChatStatus("সার্ভারের সাথে সংযোগ হচ্ছে...", "warn");
    connTimer = setTimeout(() => {
        if (roomId === activeChatRoom && !serverOk) {
            setChatStatus("সার্ভারের সাথে সংযোগ হচ্ছে না। ইন্টারনেট বা Firestore Rules চেক করুন।", "err");
        }
    }, 10000);

    const q = query(
        collection(db, "chats", roomId, "messages"),
        orderBy("createdAt", "desc"),
        limit(150)
    );

    unsubscribeChat = onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
        if (roomId !== activeChatRoom) return;

        if (!snap.metadata.fromCache) {
            serverOk = true;
            clearTimeout(connTimer);
            setChatStatus("সংযুক্ত", "ok");
        }

        const box = $("chat-messages");
        if (!box) return;

        const msgs = [];
        snap.forEach((d) => msgs.push({ data: d.data(), pending: d.metadata.hasPendingWrites }));
        msgs.reverse();

        box.innerHTML = "";
        if (msgs.length === 0) {
            box.innerHTML = `<div class="empty-state">এখনো কোনো মেসেজ নেই। প্রথম মেসেজ আপনিই পাঠান!</div>`;
            return;
        }

        msgs.forEach(({ data: m, pending }) => {
            const isMine = m.senderId === currentUser.uid;
            const text = m.text ?? m.message ?? "";
            const div = document.createElement("div");
            div.className = `bubble ${isMine ? "mine" : "theirs"}`;
            div.innerHTML = `
                ${!isMine ? `<div class="bubble-name">${esc(m.senderName || "সদস্য")}</div>` : ""}
                <div>${esc(text)}</div>
                <div class="bubble-time">${pending ? "পাঠানো হচ্ছে..." : fmtTime(m.createdAt)}</div>
            `;
            box.appendChild(div);
        });
        box.scrollTop = box.scrollHeight;
    }, (err) => {
        console.error("Chat listener error:", err);
        clearTimeout(connTimer);
        setChatStatus("", "");
        const box = $("chat-messages");
        if (box) {
            box.innerHTML = `<div class="chat-error">চ্যাট লোড করা যায়নি।<br>
                Firebase Console → Firestore → Rules এ chats এর পড়ার অনুমতি দিন।<br>
                <small>${esc(err.code || err.message)}</small></div>`;
        }
    });
};

window.sendMessage = async function () {
    const input = $("chat-input");
    if (!input || !currentUser) return;

    const text = input.value.trim();
    if (!text) return;

    const senderName =
        (currentProfile && currentProfile.name) ||
        currentUser.displayName ||
        currentUser.email ||
        "সদস্য";

    input.value = "";
    input.focus();

    // কানেকশন না থাকলে addDoc কখনো শেষ হয় না; তাই ১০ সেকেন্ড পর সতর্কবার্তা
    const warn = setTimeout(() => {
        setChatStatus("মেসেজ সার্ভারে পৌঁছায়নি। ইন্টারনেট বা Firestore Rules চেক করুন।", "err");
    }, 10000);

    try {
        await addDoc(collection(db, "chats", activeChatRoom, "messages"), {
            text,
            senderId: currentUser.uid,
            senderName,
            createdAt: serverTimestamp()
        });
        clearTimeout(warn);
    } catch (err) {
        clearTimeout(warn);
        console.error("Send message error:", err);
        input.value = text;
        setChatStatus("মেসেজ পাঠানো যায়নি: " + (err.code || err.message), "err");
    }
};

/* ============================================================
   নোটিফিকেশন
   ============================================================ */
async function pushNotification(message) {
    await addDoc(collection(db, "notifications"), {
        message,
        authorId: currentUser ? currentUser.uid : null,
        createdAt: serverTimestamp()
    });
}

const seenKey = () => "cc_notif_seen_" + (currentUser ? currentUser.uid : "x");
function getLastSeen() { try { return Number(localStorage.getItem(seenKey()) || 0); } catch { return 0; } }
function setLastSeen() { try { localStorage.setItem(seenKey(), String(Date.now())); } catch {} }

function listenNotifications() {
    const q = query(collection(db, "notifications"), orderBy("createdAt", "desc"), limit(30));
    onSnapshot(q, (snap) => {
        const badge = $("notif-badge");
        const list = $("notif-list");
        if (!badge || !list) return;

        list.innerHTML = "";
        let unseen = 0;
        const lastSeen = getLastSeen();

        if (snap.empty) list.innerHTML = `<div class="empty-state">কোনো নোটিফিকেশন নেই।</div>`;

        snap.forEach((d) => {
            const n = d.data();
            if (n.authorId !== currentUser.uid && tsMillis(n.createdAt) > lastSeen) unseen++;
            const item = document.createElement("div");
            item.className = "notif-item";
            item.innerHTML = `<div>${esc(n.message)}</div><div class="notif-time">${fmtTime(n.createdAt)}</div>`;
            list.appendChild(item);
        });

        if (notifOpen) { setLastSeen(); unseen = 0; }

        if (unseen > 0) {
            badge.textContent = unseen > 9 ? "9+" : unseen;
            badge.classList.remove("hidden");
        } else {
            badge.classList.add("hidden");
        }
    }, (err) => console.error("Notifications listener error:", err));
}

window.toggleNotifications = function () {
    const dd = $("notif-dropdown");
    if (!dd) return;
    dd.classList.toggle("hidden");
    notifOpen = !dd.classList.contains("hidden");
    if (notifOpen) {
        setLastSeen();
        const badge = $("notif-badge");
        if (badge) badge.classList.add("hidden");
    }
};
window.toggleNotifDropdown = window.toggleNotifications;

document.addEventListener("click", (e) => {
    const dd = $("notif-dropdown");
    if (!dd || dd.classList.contains("hidden")) return;
    if (dd.contains(e.target) || e.target.closest(".icon-btn")) return;
    dd.classList.add("hidden");
    notifOpen = false;
});

/* ============================================================
   সেকশন নেভিগেশন (ডেস্কটপে স্ক্রল, মোবাইলে ভিউ বদল)
   ============================================================ */
window.focusSection = function (name) {
    document.querySelectorAll("[data-tab]").forEach((b) => {
        b.classList.toggle("active", b.dataset.tab === name);
    });

    if (isMobile()) {
        document.body.dataset.view = name;
        window.scrollTo({ top: 0 });
        if (name === "chat") {
            setTimeout(() => {
                const box = $("chat-messages");
                if (box) box.scrollTop = box.scrollHeight;
            }, 50);
        }
        return;
    }

    if (name === "chat") {
        const sec = $("chat-section");
        if (sec) sec.scrollIntoView({ behavior: "smooth", block: "center" });
        const inp = $("chat-input");
        if (inp) inp.focus();
    } else if (name === "notices") {
        const sec = $("notice-section");
        if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
    }
};
window.switchTopTab = window.focusSection;