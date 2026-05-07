// =====================================================
// DocuMind AI — app.js  (clean rewrite)
// Auth → Upload → PDF Extract → OpenAI → Chat/Summary
// =====================================================

if (typeof pdfjsLib !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}AIzaSyCCDq7vMVQrTF7Mb9jSid-5x8L96ScUnJg'

// ── Pure helpers (no DOM) ──────────────────────────
const AUTH_KEY = 'documind_users';
const SES_KEY  = 'documind_session';

const DEFAULT_API_KEY = 'YOUR API KEY';
const DEFAULT_MODEL = 'gemini-2.0-flash';

const state = {
  files: [], documents: [],
  apiKey: sessionStorage.getItem('oai_key') || DEFAULT_API_KEY,
  model:  sessionStorage.getItem('oai_model') || DEFAULT_MODEL,
  isPlaying: false,
};

function getUsers(){ return JSON.parse(localStorage.getItem(AUTH_KEY)||'{}'); }
function saveUsers(u){ localStorage.setItem(AUTH_KEY, JSON.stringify(u)); }
function hashPw(pw){
  let h=0; for(let i=0;i<pw.length;i++) h=(Math.imul(31,h)+pw.charCodeAt(i))|0;
  return h.toString(36);
}
function getCurrentUser(){
  const uid = sessionStorage.getItem(SES_KEY);
  return uid ? (getUsers()[uid]||null) : null;
}
function loginUser(email,pw){
  const users=getUsers(), u=users[email];
  if(!u) return {error:'No account found with this email.'};
  if(u.passwordHash!==hashPw(pw)) return {error:'Incorrect password.'};
  sessionStorage.setItem(SES_KEY,email);
  return {user:u};
}
function registerUser(name,email,pw){
  const users=getUsers();
  if(users[email]) return {error:'Account already exists. Sign in instead.'};
  users[email]={name,email,passwordHash:hashPw(pw),apiKey:'',model:'gpt-4o-mini'};
  saveUsers(users); sessionStorage.setItem(SES_KEY,email);
  return {user:users[email]};
}
function saveUserField(field,value){
  const uid=sessionStorage.getItem(SES_KEY); if(!uid) return;
  const users=getUsers();
  if(users[uid]){users[uid][field]=value;saveUsers(users);}
}
function getFileIcon(n){
  const e=n.split('.').pop().toLowerCase();
  return e==='pdf'?'📄':['mp3','wav','ogg'].includes(e)?'🎵':['mp4','mov','avi'].includes(e)?'🎬':'📁';
}
function getFileType(n){
  const e=n.split('.').pop().toLowerCase();
  return e==='pdf'?'PDF Document':['mp3','wav','ogg'].includes(e)?'Audio File':['mp4','mov','avi'].includes(e)?'Video File':'File';
}
function isMedia(n){return ['mp3','wav','ogg','mp4','mov','avi'].includes(n.split('.').pop().toLowerCase());}
function formatSize(b){return b<1024?b+' B':b<1048576?(b/1024).toFixed(1)+' KB':(b/1048576).toFixed(1)+' MB';}
function sleep(ms){return new Promise(r=>setTimeout(r,ms));}
function escHtml(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>');}

// ── Everything DOM-related starts here ────────────
document.addEventListener('DOMContentLoaded', () => {

  const $ = id => document.getElementById(id);

  // ── DOM refs ──
  const authOverlay   = $('authOverlay');
  const authForm      = $('authForm');
  const authError     = $('authError');
  const authTitle     = $('authTitle');
  const authSubtitle  = $('authSubtitle');
  const authSubmit    = $('authSubmit');
  const nameField     = $('nameField');
  const confirmField  = $('confirmField');
  const tabLogin      = $('tabLogin');
  const tabRegister   = $('tabRegister');
  const sidebar       = $('sidebar');
  const uploadZone    = $('uploadZone');
  const fileInput     = $('fileInput');
  const uploadQueue   = $('uploadQueue');
  const queueList     = $('queueList');
  const chatMessages  = $('chatMessages');
  const chatInput     = $('chatInput');
  const toastContainer= $('toastContainer');
  const summaryEmpty  = $('summaryEmpty');
  const summaryGrid   = $('summaryGrid');
  const timelineEmpty = $('timelineEmpty');
  const timelineContent=$('timelineContent');
  const chatBadge     = $('chatBadge');
  const apiKeyStatus  = $('apiKeyStatus');
  const settingsModal = $('settingsModal');
  const apiKeyInput   = $('apiKeyInput');
  const modelSelect   = $('modelSelect');
  const overlay       = $('processingOverlay');
  const overlayProg   = $('overlayProgress');
  const overlayLabel  = $('overlayProgressLabel');
  const overlayMsg    = $('overlayMessage');

  // ── Toast ──
  function showToast(type,msg){
    const icons={success:'✅',error:'❌',info:'ℹ️'};
    const t=document.createElement('div');
    t.className='toast '+type;
    t.innerHTML=`<span class="toast-icon">${icons[type]||'💬'}</span><span class="toast-text">${msg}</span>`;
    toastContainer.appendChild(t);
    setTimeout(()=>{t.style.opacity='0';t.style.transition='opacity 0.3s';setTimeout(()=>t.remove(),300);},4000);
  }

  // ── Auth UI ──
  let authMode='login';

  function setAuthError(msg){
    authError.textContent=msg;
    authError.classList.toggle('visible',!!msg);
  }
  function setAuthMode(mode){
    authMode=mode; const r=mode==='register';
    nameField.style.display    = r?'flex':'none';
    confirmField.style.display = r?'flex':'none';
    authTitle.textContent    = r?'Create an account':'Welcome back';
    authSubtitle.textContent = r?'Fill in your details to get started':'Sign in to your account to continue';
    authSubmit.textContent   = r?'Create Account':'Sign In';
    $('authToggleText').textContent = r?'Already have an account?':"Don't have an account?";
    $('authToggleLink').textContent = r?'Sign in':'Create one';
    tabLogin.classList.toggle('active',!r);
    tabRegister.classList.toggle('active',r);
    setAuthError('');
  }

  tabLogin.addEventListener('click',()=>setAuthMode('login'));
  tabRegister.addEventListener('click',()=>setAuthMode('register'));
  $('authToggleLink').addEventListener('click',()=>setAuthMode(authMode==='login'?'register':'login'));
  $('toggleAuthPwd').addEventListener('click',function(){
    const inp=$('authPassword');
    inp.type=inp.type==='password'?'text':'password';
    this.textContent=inp.type==='password'?'Show':'Hide';
  });

  authForm.addEventListener('submit',e=>{
    e.preventDefault();
    try {
      const email=$('authEmail').value.trim().toLowerCase();
      const pw=$('authPassword').value;
      setAuthError('');
      if(!email){setAuthError('Please enter your email.');return;}
      if(!pw){setAuthError('Please enter a password.');return;}
      if(authMode==='login'){
        const res=loginUser(email,pw);
        if(res.error){setAuthError(res.error);return;}
        onAuthSuccess(res.user);
      } else {
        if(pw.length<6){setAuthError('Password must be at least 6 characters.');return;}
        const confirm=$('authConfirm').value;
        if(pw!==confirm){setAuthError('Passwords do not match.');return;}
        const name=$('authName').value.trim()||email.split('@')[0];
        const res=registerUser(name,email,pw);
        if(res.error){setAuthError(res.error);return;}
        onAuthSuccess(res.user);
      }
    } catch(err){
      setAuthError('Error: '+err.message);
      console.error('Auth error:',err);
    }
  });

  function onAuthSuccess(user){
    authOverlay.classList.add('hidden');
    state.apiKey = user.apiKey || DEFAULT_API_KEY;
    state.model  = user.model || DEFAULT_MODEL;
    
    // Make sure we're using gemini if it's the default key
    if (state.apiKey === DEFAULT_API_KEY) {
      sessionStorage.setItem('oai_provider', 'gemini');
      // state_provider is declared later; set sessionStorage directly here
    }
    
    sessionStorage.setItem('oai_key',state.apiKey);
    sessionStorage.setItem('oai_model',state.model);
    updateKeyStatus();
    $('currentUserName').textContent = user.name||user.email;
    $('currentUserAvatar').textContent = (user.name||user.email).charAt(0).toUpperCase();
    showToast('success',`👋 Welcome, ${user.name||user.email}!`);
  }

  // ── Logout ──
  $('logoutBtn').addEventListener('click',()=>{
    sessionStorage.removeItem(SES_KEY);
    sessionStorage.removeItem('oai_key');
    sessionStorage.removeItem('oai_model');
    sessionStorage.removeItem('oai_provider');
    state.documents=[]; state.files=[]; 
    state.apiKey=DEFAULT_API_KEY; 
    state.model=DEFAULT_MODEL;
    $('filesList').innerHTML='<div class="files-empty">No files uploaded yet</div>';
    summaryEmpty.style.display='flex'; summaryGrid.style.display='none'; summaryGrid.innerHTML='';
    timelineEmpty.style.display='flex'; timelineContent.style.display='none';
    $('currentUserName').textContent='Not logged in';
    $('currentUserAvatar').textContent='?';
    apiKeyStatus.textContent='No API Key';
    resetChatWelcome();
    authOverlay.classList.remove('hidden');
    $('authEmail').value=''; $('authPassword').value='';
    setAuthMode('login');
    showToast('info','You have been signed out.');
  });

  // ── Auto-login ──
  const existing=getCurrentUser();
  if(existing) onAuthSuccess(existing);

  // ── Sidebar toggle ──
  $('sidebarToggle').addEventListener('click',()=>sidebar.classList.toggle('collapsed'));
  $('topbarMenuBtn').addEventListener('click',()=>sidebar.classList.toggle('mobile-open'));
  document.addEventListener('click',e=>{
    if(window.innerWidth<=768&&!sidebar.contains(e.target)&&!$('topbarMenuBtn').contains(e.target))
      sidebar.classList.remove('mobile-open');
  });

  // ── View switching ──
  const viewTitles={upload:'Upload Files',chat:'AI Chat',summary:'Summaries',timeline:'Timestamps'};
  function switchView(view){
    document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n=>n.classList.remove('active'));
    $(`view-${view}`).classList.add('active');
    $(`nav-${view}`).classList.add('active');
    $('topbarTitle').textContent=viewTitles[view];
    if(view==='chat') chatBadge.style.display='none';
  }
  document.querySelectorAll('.nav-item').forEach(btn=>{
    btn.addEventListener('click',()=>switchView(btn.dataset.view));
  });

  const state_provider = { value: sessionStorage.getItem('oai_provider') || 'gemini' };

  // ── Settings ──
  function updateKeyStatus(){
    apiKeyStatus.textContent=state.apiKey?'✅ Key Saved':'No API Key';
  }
  updateKeyStatus();

  // Update modal labels when provider changes
  function onProviderChange(){
    const p = $('providerSelect').value;
    const isGemini = p === 'gemini';
    $('keyLabel').textContent = isGemini ? 'Google Gemini API Key' : 'OpenAI API Key';
    apiKeyInput.placeholder   = isGemini ? 'AIza...' : 'sk-...';
    $('keyHint').style.display = isGemini ? 'block' : 'none';
    // Swap model options
    modelSelect.innerHTML = isGemini
      ? `<option value="gemini-2.0-flash">Gemini 2.0 Flash (Free &amp; Fast) ⭐</option>
         <option value="gemini-2.0-flash-lite">Gemini 2.0 Flash Lite (Fastest)</option>`
      : `<option value="gpt-4o-mini">GPT-4o Mini (Fast)</option>
         <option value="gpt-4o">GPT-4o (Best)</option>`;
  }

  $('openSettings').addEventListener('click',()=>{
    const p = state_provider.value;
    $('providerSelect').value = p;
    apiKeyInput.value = state.apiKey;
    onProviderChange();
    modelSelect.value = state.model;
    settingsModal.style.display='flex';
  });
  $('providerSelect').addEventListener('change', onProviderChange);
  const closeModal=()=>{settingsModal.style.display='none';};
  $('closeSettings').addEventListener('click',closeModal);
  $('closeSettingsBtn').addEventListener('click',closeModal);
  settingsModal.addEventListener('click',e=>{if(e.target===settingsModal)closeModal();});
  $('toggleKeyVisibility').addEventListener('click',function(){
    const h=apiKeyInput.type==='password';
    apiKeyInput.type=h?'text':'password';
    this.textContent=h?'Hide':'Show';
  });
  $('saveApiKey').addEventListener('click',()=>{
    const key=apiKeyInput.value.trim();
    const provider = $('providerSelect').value;
    if(provider==='openai' && key && !key.startsWith('sk-')){
      showToast('error','OpenAI keys start with sk-'); return;
    }
    state.apiKey=key; state.model=modelSelect.value;
    state_provider.value=provider;
    sessionStorage.setItem('oai_key',key);
    sessionStorage.setItem('oai_model',state.model);
    sessionStorage.setItem('oai_provider',provider);
    saveUserField('apiKey',key); saveUserField('model',state.model); saveUserField('provider',provider);
    updateKeyStatus(); closeModal();
    showToast('success',key?`✅ ${provider==='gemini'?'Gemini':'OpenAI'} key saved!`:'Key cleared.');
  });

  // ── Upload ──
  $('browseBtn').addEventListener('click',e=>{e.stopPropagation();fileInput.click();});
  uploadZone.addEventListener('click',()=>fileInput.click());
  uploadZone.addEventListener('dragover',e=>{e.preventDefault();uploadZone.classList.add('drag-over');});
  uploadZone.addEventListener('dragleave',()=>uploadZone.classList.remove('drag-over'));
  uploadZone.addEventListener('drop',e=>{
    e.preventDefault(); uploadZone.classList.remove('drag-over');
    addFiles([...e.dataTransfer.files]);
  });
  fileInput.addEventListener('change',()=>{addFiles([...fileInput.files]);fileInput.value='';});

  function addFiles(newFiles){
    newFiles.forEach(f=>{
      if(!state.files.find(x=>x.name===f.name&&x.size===f.size)) state.files.push(f);
    });
    renderQueue();
  }
  function renderQueue(){
    if(!state.files.length){uploadQueue.style.display='none';return;}
    uploadQueue.style.display='block'; queueList.innerHTML='';
    state.files.forEach((f,i)=>{
      const item=document.createElement('div'); item.className='queue-item';
      item.innerHTML=`<span class="queue-item-icon">${getFileIcon(f.name)}</span>
        <div class="queue-item-info"><div class="queue-item-name">${f.name}</div>
        <div class="queue-item-size">${getFileType(f.name)} · ${formatSize(f.size)}</div></div>
        <span class="queue-item-status">Ready</span>
        <button class="queue-item-remove" data-i="${i}" title="Remove">×</button>`;
      queueList.appendChild(item);
    });
    queueList.querySelectorAll('.queue-item-remove').forEach(btn=>{
      btn.addEventListener('click',()=>{state.files.splice(+btn.dataset.i,1);renderQueue();});
    });
  }
  $('clearQueueBtn').addEventListener('click',()=>{state.files=[];renderQueue();});

  // ── Process files ──
  $('processFilesBtn').addEventListener('click',async()=>{
    if(!state.files.length) return;
    if(!state.apiKey){
      showToast('error','⚠️ Enter your API key in ⚙️ Settings first.');
      $('openSettings').click(); return;
    }
    await runProcessing();
  });

  async function runProcessing(){
    overlay.style.display='flex';
    const total=state.files.length, newDocs=[];
    for(let i=0;i<total;i++){
      const f=state.files[i];
      const pct=Math.round((i/total)*80);
      setOverlay(pct,`Reading ${f.name}…`);
      const ext=f.name.split('.').pop().toLowerCase();
      let text='';
      if(ext==='pdf') text=await extractPdfText(f);
      else if(isMedia(f.name)) text=`[Media file: ${f.name} — transcription requires Whisper API backend]`;
      else text=await f.text().catch(()=>'');
      setOverlay(pct+15,`Summarising ${f.name} with AI…`);
      const summary=await generateSummary(f.name,text);
      newDocs.push({name:f.name,type:getFileType(f.name),icon:getFileIcon(f.name),text,summary});
    }
    setOverlay(100,'Done!');
    setTimeout(()=>{
      overlay.style.display='none';
      state.documents.push(...newDocs);
      state.files=[];
      renderQueue(); updateSidebarFiles(); buildSummaryCards(); buildTimestamps();
      chatBadge.style.display='inline-flex';
      showToast('success',`✅ ${newDocs.length} file(s) processed!`);
      switchView('summary');
    },600);
  }

  function setOverlay(pct,msg){
    overlayProg.style.width=pct+'%';
    overlayLabel.textContent=pct+'%';
    overlayMsg.textContent=msg;
  }

  // ── PDF extraction ──
  async function extractPdfText(file){
    if(typeof pdfjsLib==='undefined') return '[PDF.js not available]';
    const buf=await file.arrayBuffer();
    const pdf=await pdfjsLib.getDocument({data:buf}).promise;
    let text='';
    const max=Math.min(pdf.numPages,30);
    for(let p=1;p<=max;p++){
      const page=await pdf.getPage(p);
      const content=await page.getTextContent();
      text+=content.items.map(s=>s.str).join(' ')+'\n';
    }
    return text.trim()||'[No extractable text in PDF]';
  }

  // ── AI API (Gemini + OpenAI) ──
  async function callAI(systemPrompt, userMessage, maxTokens=800){
    if(!state.apiKey) throw new Error('No API key set.');
    // Always read latest model from sessionStorage in case settings were updated
    state.model = sessionStorage.getItem('oai_model') || state.model;
    const provider = sessionStorage.getItem('oai_provider') || 'gemini';
    if(provider === 'gemini'){
      // Map old model IDs to current supported ones
      const modelMap = {
        'gemini-1.5-flash': 'gemini-2.0-flash',
        'gemini-1.5-pro':   'gemini-2.0-flash',
      };
      const rawModel = state.model.startsWith('gemini') ? state.model : 'gemini-2.0-flash';
      const model = modelMap[rawModel] || rawModel;
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${state.apiKey}`;
      const body = {
        system_instruction: { parts:[{text: systemPrompt}] },
        contents: [{ role:'user', parts:[{text: userMessage}] }],
        generationConfig: { maxOutputTokens: maxTokens, temperature: 0.4 }
      };
      const res = await fetch(url, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});
      if(!res.ok){const e=await res.json().catch(()=>({})); throw new Error(e?.error?.message||`Gemini error ${res.status}`);}
      const data = await res.json();
      return data.candidates[0].content.parts[0].text.trim();
    } else {
      const res = await fetch('https://api.openai.com/v1/chat/completions',{
        method:'POST',
        headers:{'Content-Type':'application/json','Authorization':`Bearer ${state.apiKey}`},
        body:JSON.stringify({model:state.model, messages:[{role:'system',content:systemPrompt},{role:'user',content:userMessage}], max_tokens:maxTokens, temperature:0.4}),
      });
      if(!res.ok){const e=await res.json().catch(()=>({})); throw new Error(e?.error?.message||`API error ${res.status}`);}
      return (await res.json()).choices[0].message.content.trim();
    }
  }

  async function generateSummary(fileName,text){
    if(!state.apiKey) return 'No API key — add one in ⚙️ Settings to generate real summaries.';
    try{
      return await callAI(
        'You are an expert document analyst. Provide a concise, well-structured summary.',
        `Summarise the content from "${fileName}" in 3-5 sentences:\n\n${text.slice(0,6000)}`,
        500
      );
    }catch(e){return `⚠️ Summary failed: ${e.message}`;}
  }

  // ── Sidebar file list ──
  function updateSidebarFiles(){
    const fl=$('filesList'); fl.innerHTML='';
    if(!state.documents.length){fl.innerHTML='<div class="files-empty">No files uploaded yet</div>';return;}
    state.documents.forEach(doc=>{
      const item=document.createElement('div'); item.className='file-item'; item.title=doc.name;
      item.innerHTML=`<span class="file-icon">${doc.icon}</span><span class="file-name">${doc.name}</span>`;
      fl.appendChild(item);
    });
  }

  // ── Summary cards ──
  function buildSummaryCards(){
    if(!state.documents.length){summaryEmpty.style.display='flex';summaryGrid.style.display='none';return;}
    summaryEmpty.style.display='none'; summaryGrid.style.display='grid'; summaryGrid.innerHTML='';
    state.documents.forEach(doc=>{
      const card=document.createElement('div'); card.className='summary-card';
      card.innerHTML=`<div class="summary-card-header">
        <span class="summary-card-icon">${doc.icon}</span>
        <div><div class="summary-card-name">${doc.name}</div><div class="summary-card-type">${doc.type}</div></div>
      </div>
      <div class="summary-card-body">${escHtml(doc.summary)}</div>
      <div class="summary-card-tags"><span class="summary-tag">AI Summary</span><span class="summary-tag">${doc.type}</span></div>`;
      summaryGrid.appendChild(card);
    });
  }

  // ── Timestamps ──
  const fakeTs=[
    {time:'0:12',label:'Introduction and overview'},
    {time:'1:45',label:'Background context'},
    {time:'3:20',label:'Main argument'},
    {time:'5:55',label:'Supporting examples'},
    {time:'8:10',label:'Analysis'},
    {time:'11:30',label:'Proposed solutions'},
    {time:'14:02',label:'Q&A discussion'},
    {time:'16:48',label:'Closing remarks'},
  ];
  function buildTimestamps(){
    const media=state.documents.filter(d=>isMedia(d.name));
    if(!media.length) return;
    timelineEmpty.style.display='none'; timelineContent.style.display='block';
    $('playerFileName').textContent=media[0].name;
    const tsList=$('timestampsList'); tsList.innerHTML='';
    fakeTs.forEach(ts=>{
      const el=document.createElement('div'); el.className='ts-item';
      el.innerHTML=`<span class="ts-time">${ts.time}</span><span class="ts-label">${ts.label}</span>
        <button class="ts-play-btn">▶ Play</button>`;
      el.querySelector('.ts-play-btn').addEventListener('click',()=>{
        showToast('info',`▶ ${ts.time} — ${ts.label}`);
      });
      tsList.appendChild(el);
    });
  }

  // ── Player ──
  let playInterval=null,progressPct=0;
  $('playPauseBtn').addEventListener('click',togglePlayback);
  function togglePlayback(){
    state.isPlaying=!state.isPlaying;
    $('playIcon').style.display =state.isPlaying?'none':'block';
    $('pauseIcon').style.display=state.isPlaying?'block':'none';
    if(state.isPlaying){
      playInterval=setInterval(()=>{
        progressPct=Math.min(progressPct+0.3,100);
        $('progressBar').style.width=progressPct+'%';
        $('currentTime').textContent=fmt(Math.floor(progressPct*0.18*60));
        if(progressPct>=100){clearInterval(playInterval);state.isPlaying=false;$('playIcon').style.display='block';$('pauseIcon').style.display='none';}
      },300);
    } else clearInterval(playInterval);
  }
  function fmt(s){return `${Math.floor(s/60)}:${(s%60).toString().padStart(2,'0')}`;}
  $('totalTime').textContent='18:00';

  // ── Chat ──
  function resetChatWelcome(){
    chatMessages.innerHTML=`<div class="chat-welcome">
      <div class="welcome-icon"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg></div>
      <h2>Hello! I'm DocuMind AI</h2>
      <p>Upload documents and ask me anything about them.</p>
      <div class="suggestion-chips">
        <button class="chip" onclick="insertChip('Summarize the uploaded document')">📄 Summarize</button>
        <button class="chip" onclick="insertChip('What are the key topics?')">🔑 Key topics</button>
        <button class="chip" onclick="insertChip('Extract important points')">📌 Key points</button>
        <button class="chip" onclick="insertChip('What is this document about?')">❓ Overview</button>
      </div>
    </div>`;
  }

  chatInput.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendMessage();}});
  $('sendBtn').addEventListener('click',sendMessage);
  chatInput.addEventListener('input',()=>{
    chatInput.style.height='auto';
    chatInput.style.height=Math.min(chatInput.scrollHeight,160)+'px';
  });

  async function sendMessage(){
    const text=chatInput.value.trim(); if(!text) return;
    appendMsg('user',text);
    chatInput.value=''; chatInput.style.height='auto';
    showTyping();
    let reply;
    if(!state.apiKey){
      reply='⚠️ No API key set. Click ⚙️ Settings in the sidebar to add your OpenAI key.';
      await sleep(600);
    } else if(!state.documents.length){
      reply='📂 No documents uploaded yet. Upload and process files first, then ask questions.';
      await sleep(400);
    } else {
      reply=await askAI(text);
    }
    removeTyping(); appendMsg('ai',escHtml(reply));
  }

  async function askAI(question){
    const context=state.documents.map(d=>`--- ${d.name} (${d.type}) ---\n${d.text.slice(0,3000)}`).join('\n\n');
    try{
      return await callAI(
        `You are DocuMind AI. Answer ONLY based on these uploaded documents. If the answer isn't in the documents say so.\n\nDocuments:\n${context}`,
        question, 700
      );
    }catch(e){return `⚠️ ${e.message}`;}
  }

  function appendMsg(role,text){
    const welcome=chatMessages.querySelector('.chat-welcome');
    if(welcome) welcome.remove();
    const now=new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
    const msg=document.createElement('div'); msg.className=`msg ${role}`;
    msg.innerHTML=`<div class="msg-avatar">${role==='ai'?'AI':'You'}</div>
      <div><div class="msg-bubble">${text}</div><div class="msg-time">${now}</div></div>`;
    chatMessages.appendChild(msg);
    chatMessages.scrollTop=chatMessages.scrollHeight;
  }

  let typingEl=null;
  function showTyping(){
    typingEl=document.createElement('div'); typingEl.className='msg ai'; typingEl.id='typingIndicator';
    typingEl.innerHTML='<div class="msg-avatar">AI</div><div class="msg-bubble"><div class="typing-dots"><span></span><span></span><span></span></div></div>';
    chatMessages.appendChild(typingEl); chatMessages.scrollTop=chatMessages.scrollHeight;
  }
  function removeTyping(){document.getElementById('typingIndicator')?.remove();}

}); // end DOMContentLoaded

// Global helper for chip buttons (called from inline onclick)
function insertChip(text){
  const inp=document.getElementById('chatInput');
  if(inp){inp.value=text;inp.focus();}
}
