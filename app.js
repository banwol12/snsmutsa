/**
 * 한줄 댓글 피드 - Frontend Logic with Supabase Realtime
 */

import { supabase } from './supabaseClient.js';

document.addEventListener('DOMContentLoaded', () => {
  // --- State ---
  let comments = [];
  let likedIds = [];

  // --- DOM Elements ---
  const themeToggle = document.getElementById('theme-toggle');
  const commentCountEl = document.getElementById('comment-count');
  const commentForm = document.getElementById('comment-form');
  const authorInput = document.getElementById('comment-author');
  const contentInput = document.getElementById('comment-content');
  const charCountEl = document.getElementById('char-count');
  const commentList = document.getElementById('comment-list');
  const emptyState = document.getElementById('empty-state');

  // --- Initializer ---
  function init() {
    loadTheme();
    // Load local likes history
    likedIds = JSON.parse(localStorage.getItem('liked_comment_ids')) || [];
    fetchComments();
    subscribeRealtime();
    setupEventListeners();
  }

  // --- Theme Management ---
  function loadTheme() {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
  }

  function toggleTheme() {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', newTheme);
  }

  // --- Helper Functions ---
  function escapeHTML(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function getAvatarLetter(name) {
    if (!name) return '익';
    return name.trim().charAt(0);
  }

  function timeAgo(timestamp) {
    const now = Date.now();
    const diff = now - timestamp;
    
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (diff < 10000) return '방금 전';
    if (minutes < 60) return `${minutes}분 전`;
    if (hours < 24) return `${hours}시간 전`;
    if (days < 30) return `${days}일 전`;
    
    const date = new Date(timestamp);
    return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
  }

  function mapComment(dbComment) {
    return {
      id: dbComment.id,
      author: dbComment.author,
      content: dbComment.content,
      timestamp: new Date(dbComment.created_at).getTime(),
      likes: dbComment.likes || 0,
      replies: (dbComment.replies || []).map(mapReply)
    }
  }

  function mapReply(dbReply) {
    return {
      id: dbReply.id,
      author: dbReply.author,
      content: dbReply.content,
      timestamp: new Date(dbReply.created_at).getTime()
    }
  }

  // --- Fetch Comments from Supabase ---
  async function fetchComments() {
    try {
      const { data, error } = await supabase
        .from('comments')
        .select(`
          *,
          replies (*)
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;

      comments = (data || []).map(mapComment);
      
      // Sort replies chronologically
      comments.forEach(c => {
        c.replies.sort((a, b) => a.timestamp - b.timestamp);
      });

      renderComments();
    } catch (err) {
      console.error('Error fetching comments from Supabase:', err);
      displaySetupInstructions();
    }
  }

  // Display helpful setup page if Supabase isn't configured
  function displaySetupInstructions() {
    emptyState.style.display = 'none';
    commentList.innerHTML = `
      <div class="empty-state" style="padding: 3rem 1.5rem; text-align: left; max-width: 550px; margin: 2rem auto; border: 1px dashed var(--border-color); border-radius: 12px; background: rgba(0,0,0,0.02);">
        <i class="fa-solid fa-database" style="font-size: 2.5rem; color: #3b82f6; margin-bottom: 1.5rem; display: block; text-align: center;"></i>
        <h3 style="margin-bottom: 1rem; text-align: center; font-size: 1.25rem;">Supabase 연동이 필요합니다</h3>
        <p style="font-size: 0.92rem; line-height: 1.6; margin-bottom: 1.5rem; color: var(--text-muted);">
          이 애플리케이션은 Supabase 데이터베이스와 연동하여 동작합니다. 아래 절차를 완료해주세요:
        </p>
        <ol style="font-size: 0.88rem; line-height: 1.7; padding-left: 1.2rem; margin-bottom: 1.5rem; color: var(--text-main);">
          <li>Supabase 프로젝트 대시보드에 접속합니다.</li>
          <li><strong>SQL Editor</strong>를 열어 새 쿼리를 작성하고 아래 SQL 스키마를 실행합니다.</li>
          <li>프로젝트 루트 폴더의 <code>.env</code> 파일에 Supabase URL과 Anon Key를 입력합니다.</li>
          <li>개발서버(Vite)를 재시작하고 페이지를 새로고침합니다.</li>
        </ol>
        <div style="background: rgba(0,0,0,0.05); padding: 1rem; border-radius: 8px; font-family: monospace; font-size: 0.75rem; overflow-x: auto; white-space: pre; margin-bottom: 1.5rem;">-- Supabase SQL Schema
CREATE TABLE comments (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  author TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  likes INTEGER DEFAULT 0
);

CREATE TABLE replies (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  comment_id UUID REFERENCES comments(id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER PUBLICATION supabase_realtime ADD TABLE comments;
ALTER PUBLICATION supabase_realtime ADD TABLE replies;</div>
        <div style="text-align: center;">
          <button onclick="window.location.reload()" class="submit-btn" style="padding: 0.6rem 1.5rem; font-size: 0.9rem; float: none; display: inline-flex; width: auto;">
            새로고침
          </button>
        </div>
      </div>
    `;
  }

  // --- Supabase Realtime Listeners ---
  function subscribeRealtime() {
    supabase
      .channel('schema-db-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'comments' }, payload => {
        handleCommentRealtime(payload);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'replies' }, payload => {
        handleReplyRealtime(payload);
      })
      .subscribe();
  }

  function handleCommentRealtime(payload) {
    const { eventType, new: newRow, old: oldRow } = payload;

    if (eventType === 'INSERT') {
      const mapped = mapComment({ ...newRow, replies: [] });
      if (!comments.some(c => c.id === mapped.id)) {
        comments.unshift(mapped);
        renderComments();
        highlightComment(mapped.id);
      }
    } else if (eventType === 'UPDATE') {
      const index = comments.findIndex(c => c.id === newRow.id);
      if (index !== -1) {
        comments[index].likes = newRow.likes;
        comments[index].author = newRow.author;
        comments[index].content = newRow.content;
        renderComments();
      }
    } else if (eventType === 'DELETE') {
      comments = comments.filter(c => c.id !== oldRow.id);
      renderComments();
    }
  }

  function handleReplyRealtime(payload) {
    const { eventType, new: newRow, old: oldRow } = payload;

    if (eventType === 'INSERT') {
      const mapped = mapReply(newRow);
      const parent = comments.find(c => c.id === newRow.comment_id);
      if (parent) {
        if (!parent.replies) parent.replies = [];
        if (!parent.replies.some(r => r.id === mapped.id)) {
          parent.replies.push(mapped);
          parent.replies.sort((a, b) => a.timestamp - b.timestamp);
          renderComments();
        }
      }
    } else if (eventType === 'DELETE') {
      comments.forEach(c => {
        if (c.replies) {
          c.replies = c.replies.filter(r => r.id !== oldRow.id);
        }
      });
      renderComments();
    }
  }

  // --- Render logic ---
  function updateCount() {
    let totalCount = comments.length;
    comments.forEach(comment => {
      if (comment.replies) {
        totalCount += comment.replies.length;
      }
    });
    commentCountEl.textContent = totalCount;
  }

  function renderComments() {
    const existingCards = commentList.querySelectorAll('.comment-card');
    existingCards.forEach(card => card.remove());

    updateCount();

    if (comments.length === 0) {
      emptyState.style.display = 'flex';
      return;
    }

    emptyState.style.display = 'none';

    comments.forEach(comment => {
      const card = createCommentCardElement(comment);
      commentList.appendChild(card);
    });
  }

  function createCommentCardElement(comment) {
    const card = document.createElement('div');
    card.className = 'comment-card';
    card.dataset.id = comment.id;

    const isLiked = likedIds.includes(comment.id);
    const likedClass = isLiked ? 'liked' : '';
    const avatarLetter = escapeHTML(getAvatarLetter(comment.author));

    card.innerHTML = `
      <div class="comment-header">
        <div class="comment-meta">
          <div class="comment-avatar">${avatarLetter}</div>
          <div class="comment-info">
            <span class="comment-author-name">${escapeHTML(comment.author)}</span>
            <span class="comment-time" data-timestamp="${comment.timestamp}">${timeAgo(comment.timestamp)}</span>
          </div>
        </div>
      </div>
      <div class="comment-body">${escapeHTML(comment.content)}</div>
      <div class="comment-footer">
        <div class="footer-left">
          <button class="like-btn ${likedClass}" data-action="like" data-id="${comment.id}">
            <i class="${isLiked ? 'fa-solid' : 'fa-regular'} fa-heart"></i>
            <span class="like-count">${comment.likes || 0}</span>
          </button>
          <button class="reply-toggle-btn" data-action="toggle-reply-box" data-id="${comment.id}">
            <i class="fa-regular fa-comment"></i> 답글
          </button>
        </div>
      </div>
      <!-- Replies Section Container -->
      <div class="replies-container" id="replies-container-${comment.id}"></div>
    `;

    // Render existing replies
    const repliesContainer = card.querySelector(`#replies-container-${comment.id}`);
    if (comment.replies && comment.replies.length > 0) {
      comment.replies.forEach(reply => {
        const replyEl = createReplyCardElement(reply, comment.id);
        repliesContainer.appendChild(replyEl);
      });
    }

    return card;
  }

  function createReplyCardElement(reply, parentId) {
    const replyCard = document.createElement('div');
    replyCard.className = 'reply-card';
    replyCard.dataset.id = reply.id;
    replyCard.dataset.parentId = parentId;

    const avatarLetter = escapeHTML(getAvatarLetter(reply.author));

    replyCard.innerHTML = `
      <div class="comment-header">
        <div class="comment-meta">
          <div class="comment-avatar" style="width: 28px; height: 28px; font-size: 0.8rem; background: linear-gradient(135deg, #10b981 0%, #3b82f6 100%)">${avatarLetter}</div>
          <div class="comment-info">
            <span class="comment-author-name" style="font-size: 0.85rem;">${escapeHTML(reply.author)}</span>
            <span class="comment-time" data-timestamp="${reply.timestamp}">${timeAgo(reply.timestamp)}</span>
          </div>
        </div>
      </div>
      <div class="comment-body" style="font-size: 0.88rem; color: var(--text-main);">${escapeHTML(reply.content)}</div>
    `;

    return replyCard;
  }

  // --- DOM Manipulation Actions ---
  async function handleCommentSubmit(e) {
    e.preventDefault();
    const author = authorInput.value.trim();
    const content = contentInput.value.trim();

    if (!author || !content) return;

    // Reset inputs
    authorInput.value = '';
    contentInput.value = '';
    charCountEl.textContent = '0';

    try {
      const { error } = await supabase
        .from('comments')
        .insert([{ author, content }]);

      if (error) throw error;
    } catch (err) {
      console.error('Error adding comment to Supabase:', err);
      alert('댓글 등록에 실패했습니다. DB 설정을 확인해주세요.');
    }
  }

  // --- Likes Flow ---
  async function handleLike(btn, id) {
    const comment = comments.find(c => c.id === id);
    if (!comment) return;

    const index = likedIds.indexOf(id);
    let newLikesCount = comment.likes;

    if (index === -1) {
      likedIds.push(id);
      newLikesCount = comment.likes + 1;
    } else {
      likedIds.splice(index, 1);
      newLikesCount = Math.max(0, comment.likes - 1);
    }

    // Save locally
    localStorage.setItem('liked_comment_ids', JSON.stringify(likedIds));

    // Update locally for visual instant response
    comment.likes = newLikesCount;
    updateLikeUI(btn, id, newLikesCount);

    try {
      const { error } = await supabase
        .from('comments')
        .update({ likes: newLikesCount })
        .eq('id', id);

      if (error) throw error;
    } catch (err) {
      console.error('Error updating likes in Supabase:', err);
    }
  }

  function updateLikeUI(btn, id, likesCount) {
    const likeCountSpan = btn.querySelector('.like-count');
    const heartIcon = btn.querySelector('i');
    const isLiked = likedIds.includes(id);

    if (isLiked) {
      btn.classList.add('liked');
      heartIcon.className = 'fa-solid fa-heart';
    } else {
      btn.classList.remove('liked');
      heartIcon.className = 'fa-regular fa-heart';
    }
    likeCountSpan.textContent = likesCount;
  }

  // --- Replies Flow ---
  function handleToggleReplyBox(btn, commentId) {
    const container = document.getElementById(`replies-container-${commentId}`);
    if (!container) return;

    const existingForm = container.querySelector('.reply-write-box');
    if (existingForm) {
      existingForm.remove();
      return;
    }

    const replyForm = document.createElement('div');
    replyForm.className = 'reply-write-box';
    replyForm.innerHTML = `
      <div style="margin-bottom: 0.5rem;">
        <input type="text" class="reply-author-input" placeholder="답글 닉네임" required style="width: 100%;" maxlength="15">
      </div>
      <textarea class="reply-content-input" placeholder="답글 내용을 적어주세요..." required maxlength="300"></textarea>
      <div class="reply-write-actions">
        <button class="btn btn-secondary cancel-reply-btn">취소</button>
        <button class="btn btn-primary submit-reply-btn">답글 등록</button>
      </div>
    `;

    const cancelBtn = replyForm.querySelector('.cancel-reply-btn');
    const submitBtn = replyForm.querySelector('.submit-reply-btn');
    const rAuthor = replyForm.querySelector('.reply-author-input');
    const rContent = replyForm.querySelector('.reply-content-input');

    cancelBtn.addEventListener('click', () => replyForm.remove());
    submitBtn.addEventListener('click', () => {
      const author = rAuthor.value.trim();
      const content = rContent.value.trim();

      if (!author || !content) {
        alert('모든 항목을 입력해주세요.');
        return;
      }

      submitReply(commentId, author, content);
      replyForm.remove();
    });

    container.insertBefore(replyForm, container.firstChild);
    rAuthor.focus();
  }

  async function submitReply(parentId, author, content) {
    try {
      const { error } = await supabase
        .from('replies')
        .insert([{ comment_id: parentId, author, content }]);

      if (error) throw error;
    } catch (err) {
      console.error('Error adding reply to Supabase:', err);
      alert('답글 등록에 실패했습니다. DB 설정을 확인해주세요.');
    }
  }

  function highlightComment(id) {
    const card = commentList.querySelector(`[data-id="${id}"]`);
    if (card) {
      card.classList.add('newly-added');
      setTimeout(() => {
        card.classList.remove('newly-added');
      }, 2000);
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  // --- Event Listeners Setup ---
  function setupEventListeners() {
    themeToggle.addEventListener('click', toggleTheme);
    commentForm.addEventListener('submit', handleCommentSubmit);
    contentInput.addEventListener('input', () => {
      charCountEl.textContent = contentInput.value.length;
    });

    commentList.addEventListener('click', (e) => {
      const target = e.target;
      const likeBtn = target.closest('.like-btn');
      if (likeBtn && likeBtn.dataset.action === 'like') {
        const id = likeBtn.dataset.id;
        handleLike(likeBtn, id);
        return;
      }

      const replyToggleBtn = target.closest('.reply-toggle-btn');
      if (replyToggleBtn && replyToggleBtn.dataset.action === 'toggle-reply-box') {
        const id = replyToggleBtn.dataset.id;
        handleToggleReplyBox(replyToggleBtn, id);
        return;
      }
    });

    // Refresh timestamps every minute
    setInterval(() => {
      const timeElements = document.querySelectorAll('.comment-time');
      timeElements.forEach(el => {
        const timestamp = parseInt(el.getAttribute('data-timestamp'));
        if (timestamp) {
          el.textContent = timeAgo(timestamp);
        }
      });
    }, 60000);
  }

  // Run initial loading
  init();
});
