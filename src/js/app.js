/* global fetch, TextDecoder */

(function () {
  const state = {
    controller: null,
    latestText: "",
  };

  // Elements
  const el = {
    form: document.querySelector('#searchForm'),
    query: document.querySelector('#query'),
    status: document.querySelector('#status'),
    output: document.querySelector('#output'),

    cancel: document.querySelector('#cancelBtn'),
    copyBtn: document.querySelector('#copyBtn'),
  };

  // 监听配置更新消息
  window.addEventListener('message', function(event) {
    if (event.data.type === 'configUpdated') {
      console.log('配置已更新', event.data.config);
      // 更新配置
      CONFIG = {
        ...CONFIG,
        ...event.data.config
      };
      console.log('配置已重新加载');
    }
  });

  // 初始化函数 - 从后端API获取配置
  async function initConfig() {
    try {
      const response = await fetch('/api/config');
      if (response.ok) {
        const config = await response.json();
        CONFIG = {
          baseUrl: 'http://172.16.0.149:12121/proxy',  // 固定使用本地代理
          apiKey: config.apiKey || '',
          csrfToken: config.csrfToken || ''
        };
        console.log('配置加载成功:', CONFIG);
      } else {
        throw new Error('配置加载失败: ' + response.status);
      }
    } catch (error) {
      console.error('初始化配置失败:', error);
      // 使用默认配置作为后备
      CONFIG = {
        baseUrl: 'http://172.16.0.149:12121/proxy',
        apiKey: '',
        csrfToken: ''
      };
    }
  }



  // 实现点击output容器触发内部链接点击的功能
  if (el.output) {
    el.output.addEventListener('click', function(e) {
      // 检查点击是否直接发生在链接上
      if (e.target.tagName === 'A') return;

      // 查找容器内的第一个链接
      const firstLink = this.querySelector('a');
      if (firstLink) {
        // 模拟点击链接
        e.preventDefault();
        firstLink.click();
      }
    });
  }

  // 配置变量（将在初始化时从后端API获取）
  let CONFIG = {
    baseUrl: '',
    apiKey: '',
    csrfToken: ''
  };

  // 页面加载完成后初始化配置
  document.addEventListener('DOMContentLoaded', async function() {
    await initConfig();
    console.log('配置初始化完成');
  });

  // 热门搜索点击事件
  document.querySelectorAll('.hot-tag').forEach(tag => {
    tag.addEventListener('click', async () => {
      const query = tag.getAttribute('data-query');
      if (!query) return;
      
      // 设置查询内容
      if (el.query) {
        el.query.value = query;
      }
      
      // 如果有表单，触发提交事件；否则直接执行搜索
      if (el.form) {
        el.form.dispatchEvent(new Event('submit'));
      } else {
        // 直接执行搜索逻辑
        await performSearch(query);
      }
    });
  });

  // 测试项目点击事件
  document.querySelectorAll('.test-item').forEach(item => {
    item.addEventListener('click', async () => {
      const query = item.getAttribute('data-query');
      if (!query) return;
      
      // 设置查询内容
      if (el.query) {
        el.query.value = query;
      }
      
      // 如果有表单，触发提交事件；否则直接执行搜索
      if (el.form) {
        el.form.dispatchEvent(new Event('submit'));
      } else {
        // 直接执行搜索逻辑
        await performSearch(query);
      }
    });
  });

  // 测试页面专用功能
  const clearResultsBtn = document.getElementById('clearResults');
  const exportResultsBtn = document.getElementById('exportResults');

  if (clearResultsBtn) {
    clearResultsBtn.addEventListener('click', () => {
      resetOutput();
      updateTestStats(0, 0);
    });
  }

  if (exportResultsBtn) {
    exportResultsBtn.addEventListener('click', () => {
      const results = {
        timestamp: new Date().toISOString(),
        content: state.latestText,
        stats: {
          completed: document.getElementById('completed')?.textContent || '0',
          successRate: document.getElementById('success-rate')?.textContent || '0%',
          avgResponse: document.getElementById('avg-response')?.textContent || '0s'
        }
      };
      
      const blob = new Blob([JSON.stringify(results, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `test-results-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  // 更新测试统计
  function updateTestStats(completed, successRate) {
    const completedEl = document.getElementById('completed');
    const successRateEl = document.getElementById('success-rate');
    
    if (completedEl) completedEl.textContent = completed;
    if (successRateEl) successRateEl.textContent = successRate + '%';
  }

  el.copyBtn.addEventListener('click', async () => {
    if (!state.latestText) return;
    try {
      // 复制纯文本内容，不包含HTML标签
      await navigator.clipboard.writeText(state.latestText);
      toast('已复制到剪贴板');
    } catch {
      toast('复制失败');
    }
  });

  el.cancel.addEventListener('click', () => {
    if (state.controller) {
      state.controller.abort();
      state.controller = null;
      setStatus('已取消');

    } else {
      setStatus('没有正在进行的请求');
      setTimeout(() => setStatus('就绪'), 1500);
    }
  });

  // 执行搜索的核心函数
  async function performSearch(message) {
    if (!message || !message.trim()) return;

    // 如果已有请求在进行中，先取消
    if (state.controller) {
      state.controller.abort();
      state.controller = null;
    }

    resetOutput();
    setStatus('打开会话...');

    try {
      // 1) open chat
      const openUrl = `${CONFIG.baseUrl}/open`;
      const openHeaders = {
        'accept': 'application/json',
        'Authorization': `Bearer ${CONFIG.apiKey}`,
        'X-CSRFTOKEN': CONFIG.csrfToken,
      };

      state.controller = new AbortController();
      const openResp = await fetch(openUrl, {
        method: 'GET',
        headers: openHeaders,
        signal: state.controller.signal,
      });
      
      if (!openResp.ok) throw new Error('open 失败: ' + openResp.status);
      const openData = await openResp.json();
      const chatId = openData.data;
      if (!chatId) throw new Error('未返回 chat_id');

      // 2) send message
      const msgUrl = `${CONFIG.baseUrl}/chat_message/${chatId}`;
      const payload = {
        message,
        stream: true,
        re_chat: false,
        image_list: [],
        document_list: [],
        audio_list: [],
        video_list: [],
        other_list: [],
        form_data: {}
      };
      
      const postHeaders = {
        'accept': '*/*',
        'Authorization': `Bearer ${CONFIG.apiKey}`,
        'Content-Type': 'application/json',
        'X-CSRFTOKEN': CONFIG.csrfToken,
      };

      setStatus('等待回复...');
      await doStream(msgUrl, postHeaders, payload);
      setStatus('完成');
    } catch (err) {
      if (err.name === 'AbortError') {
        setStatus('已取消');
  
      } else {
        setStatus('错误');
  
      }
    } finally {
      state.controller = null;
    }
  }

  // 表单提交事件
  if (el.form) {
    el.form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const message = el.query.value.trim();
      if (!message) return;
      await performSearch(message);
    });
  }

  async function doStream(url, headers, body) {
    const controller = (state.controller = new AbortController());
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    
    if (!resp.ok) {
      const t = await resp.text();
      logLine(`[stream] status=${resp.status} body=${t}`);
      throw new Error('HTTP ' + resp.status);
    }
    
    const reader = resp.body.getReader();
    const decoder = new TextDecoder('utf-8');
    setStatus('流式接收中...');
    
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        const chunk = decoder.decode(value, { stream: true });
        
        for (const line of chunk.split(/\r?\n/)) {
          if (!line) continue;
          if (!line.startsWith('data:')) continue;
          
          const dataStr = line.slice(5).trim();
          if (!dataStr) continue;
          
          try {
            const obj = JSON.parse(dataStr);
            const content = obj?.content;
            if (typeof content === 'string') {
              appendOutput(content);
            }
          } catch (e) {
            // ignore non-JSON
          }
        }
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        // 用户取消了请求，关闭reader
        reader.cancel();
        throw err;
      }
      throw err;
    }
  }

  function resetOutput() {
    el.output.innerHTML = '';
    state.latestText = '';

  }
  
  function appendOutput(text) {
    state.latestText += text;
    
    // 使用增强的链接检测和渲染函数
    const htmlText = detectAndRenderLinks(state.latestText);
    
    console.log('🟦 设置 innerHTML 之前:', el.output.innerHTML.substring(0, 100));
    el.output.innerHTML = htmlText;
    console.log('🟩 设置 innerHTML 之后:', el.output.innerHTML.substring(0, 100));
    
    // 调试：检查是否包含链接标签
    if (htmlText.includes('<a href=')) {
      console.log('✅ 检测到链接标签:', htmlText.match(/<a href="[^"]*"[^>]*>[^<]*<\/a>/g));
    } else {
      console.log('❌ 没有检测到链接标签');
    }
    
    // 验证实际DOM中的链接
    const links = el.output.querySelectorAll('a');
    console.log('🔗 DOM中的链接数量:', links.length);
    if (links.length > 0) {
      console.log('🔗 第一个链接:', links[0].outerHTML);
    }
  }
  
  // 优化链接转换函数，处理流式接收的链接
  function convertLinksToHtml(text) {
    // 匹配URL的正则表达式（支持http、https、ftp等协议）
    // 改进正则表达式，更好地处理流式接收的链接
    const urlRegex = /(https?:\/\/[^\s<>"{}|\\^`\[\]]+)/gi;
    
    // 调试：检查原始文本中的链接
    const matches = text.match(urlRegex);
    if (matches) {
      console.log('🔍 检测到链接:', matches);
    }
    
    // 将URL替换为可点击的链接
    const result = text.replace(urlRegex, (url) => {
      // 确保URL是完整的
      const cleanUrl = url.trim();
      if (cleanUrl) {
        const linkHtml = `<a href="${cleanUrl}" target="_blank" rel="noopener noreferrer">${cleanUrl}</a>`;
        console.log('🔗 生成链接HTML:', linkHtml);
        return linkHtml;
      }
      return url;
    });
    
    return result;
  }
  
  // 更强大的链接检测和渲染函数
  function detectAndRenderLinks(text) {
    // 先检测是否是政策信息格式
    if (text.includes('政策一：') || text.includes('政策二：') || text.includes('政策三：')) {
      return renderPolicyInfo(text);
    }
    return convertLinksToHtml(text);
  }
  
     // 政策信息渲染函数 - 优化版本，去除冗余信息
   function renderPolicyInfo(text) {
     // 解析政策信息，去除冗余
     const policyData = parsePolicyData(text);
     
     // 生成HTML
     let htmlText = '<div class="policy-container">';
     
     for (const policy of policyData) {
       htmlText += `
         <div class="policy-block">
           <h3 class="policy-title">政策${policy.number}：</h3>
           <div class="policy-name">${policy.name}</div>
           <div class="policy-date">📅 发布日期: ${policy.date}</div>
           <div class="policy-number">📋 文号：${policy.docNumber}</div>
           <div class="policy-link">🔗 链接：<a href="${policy.link}" target="_blank" rel="noopener noreferrer">${policy.link}</a></div>
         </div>
       `;
     }
     
     htmlText += '</div>';
     return htmlText;
   }
  
        // 解析政策数据，去除冗余信息
   function parsePolicyData(text) {
     const policies = new Map();
     
     // 使用长分隔符"———"分割文本为不同部分
     const sections = text.split(/———+/);
     
     for (const section of sections) {
       if (!section.trim()) continue;
       
       // 在每个部分中查找政策编号
       const policyMatch = section.match(/政策([一二三四五六七八九十]+)：/);
       if (!policyMatch) continue;
       
       const policyNumber = policyMatch[1];
       const content = section.replace(/政策([一二三四五六七八九十]+)：/, '');
       
       if (!policies.has(policyNumber)) {
         policies.set(policyNumber, {
           number: policyNumber,
           name: '',
           date: '',
           docNumber: '',
           link: ''
         });
       }
       
       const policy = policies.get(policyNumber);
       
       // 解析政策基本信息
       const nameMatch = content.match(/政策：(.+?)(?=\n|$)/);
       if (nameMatch && !policy.name) {
         policy.name = nameMatch[1];
       }
       
       // 如果没有找到"政策："格式，尝试匹配政策名称的其他格式
       if (!policy.name) {
         const altNameMatch = content.match(/^(.+?)(?=发布日期|$)/);
         if (altNameMatch) {
           policy.name = altNameMatch[1].trim();
         }
       }
       
       const dateMatch = content.match(/发布日期:\s*(.+?)(?=\n|$)/);
       if (dateMatch && !policy.date) {
         policy.date = dateMatch[1];
       }
       
       const docNumberMatch = content.match(/文号：(.+?)(?=\n|$)/);
       if (docNumberMatch && !policy.docNumber) {
         policy.docNumber = docNumberMatch[1];
       }
       
       const linkMatch = content.match(/链接：(.+?)(?=\n|$)/);
       if (linkMatch && !policy.link) {
         policy.link = linkMatch[1];
       }
     }
     
     return Array.from(policies.values());
   }
  
  
  
  function setStatus(text) { 
    el.status.textContent = text; 
  }
  
  function toast(text) {
    setStatus(text);
    setTimeout(() => setStatus('就绪'), 1500);
  }
})();


