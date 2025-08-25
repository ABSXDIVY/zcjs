// 设置页面JavaScript
// 检查当前页面是否包含必要的DOM元素
function checkRequiredElements() {
    const requiredElements = [
        'settingsForm',
        'statusMessage',
        'profileSelect',
        'switchProfileBtn',
        'addProfileBtn',
        'currentApiKey',
        'currentCsrfToken',
        'currentBaseUrl',
        'profileName',
        'apiKey',
        'csrfToken',
        'baseUrl'
    ];
    
    const missingElements = [];
    for (const id of requiredElements) {
        if (!document.getElementById(id)) {
            missingElements.push(id);
        }
    }
    
    return missingElements.length === 0;
}

document.addEventListener('DOMContentLoaded', function() {
    // 检查是否在正确的页面中加载
    if (!checkRequiredElements()) {
        console.warn('settings.js在不支持的页面中加载，部分功能可能无法正常工作');
        return;
    }
    
    const form = document.getElementById('settingsForm');
    const statusMessage = document.getElementById('statusMessage');
    const profileSelect = document.getElementById('profileSelect');
    const switchProfileBtn = document.getElementById('switchProfileBtn');
    const addProfileBtn = document.getElementById('addProfileBtn');
    
    // 加载当前配置和配置列表
    loadConfigData();
    
    // 表单提交处理（保存配置）
    form.addEventListener('submit', async function(e) {
        e.preventDefault();
        
        const formData = new FormData(form);
        const profileName = formData.get('profileName').trim();
        const apiKey = formData.get('apiKey').trim();
        const csrfToken = formData.get('csrfToken').trim();
        const baseUrl = formData.get('baseUrl').trim();
        
        if (!profileName) {
            showStatus('请输入配置名称', 'error');
            return;
        }
        
        const updateData = {
            profile_name: profileName,
            update_profile: {
                apiKey: apiKey,
                csrfToken: csrfToken,
                baseUrl: baseUrl || 'http://172.16.0.114:8080/chat/api'
            }
        };
        
        try {
            const response = await fetch('/api/config', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(updateData)
            });
            
            if (response.ok) {
                const result = await response.json();
                showStatus(result.message, 'success');
                // 保存成功后，重新加载配置
                loadConfigData();
                // 更新主页面配置
                if (window.opener) {
                    window.opener.postMessage({ type: 'configUpdated' }, '*');
                }
            } else {
                const error = await response.json();
                throw new Error(error.error || '保存失败');
            }
        } catch (error) {
            showStatus('保存失败：' + error.message, 'error');
        }
    });
    
    // 切换配置
    switchProfileBtn.addEventListener('click', async function() {
        const selectedProfile = profileSelect.value;
        if (!selectedProfile) {
            showStatus('请选择一个配置', 'error');
            return;
        }
        
        try {
            const response = await fetch('/api/config', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ switch_profile: selectedProfile })
            });
            
            if (response.ok) {
                const result = await response.json();
                showStatus(result.message, 'success');
                // 切换成功后，重新加载配置
                loadConfigData();
                // 更新主页面配置
                if (window.opener) {
                    window.opener.postMessage({ type: 'configUpdated' }, '*');
                }
            } else {
                const error = await response.json();
                throw new Error(error.error || '切换失败');
            }
        } catch (error) {
            showStatus('切换失败：' + error.message, 'error');
        }
    });
    
    // 添加新配置
    addProfileBtn.addEventListener('click', async function() {
        const formData = new FormData(form);
        const profileName = formData.get('profileName').trim();
        const apiKey = formData.get('apiKey').trim();
        const csrfToken = formData.get('csrfToken').trim();
        const baseUrl = formData.get('baseUrl').trim();
        
        if (!profileName) {
            showStatus('请输入配置名称', 'error');
            return;
        }
        
        const addData = {
            profile_name: profileName,
            add_profile: {
                apiKey: apiKey,
                csrfToken: csrfToken,
                baseUrl: baseUrl || 'http://172.16.0.114:8080/chat/api'
            }
        };
        
        try {
            const response = await fetch('/api/config', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(addData)
            });
            
            if (response.ok) {
                const result = await response.json();
                showStatus(result.message, 'success');
                // 添加成功后，重新加载配置
                loadConfigData();
                // 清空表单
                form.reset();
            } else {
                const error = await response.json();
                throw new Error(error.error || '添加失败');
            }
        } catch (error) {
            showStatus('添加失败：' + error.message, 'error');
        }
    });
    
    // 加载配置数据（包括当前配置和配置列表）
async function loadConfigData() {
    try {
        // 检查是否在正确的页面中加载
        if (!checkRequiredElements()) {
            console.warn('无法加载配置数据：缺少必要的DOM元素');
            return;
        }
        
        console.log('开始加载配置数据...');
        
        // 使用兼容Edge的fetch方法
        let response;
        try {
            response = await fetch('/api/config');
        } catch (fetchError) {
            // 如果fetch失败，尝试使用XMLHttpRequest作为备选
            console.warn('Fetch failed, trying XMLHttpRequest:', fetchError);
            response = await new Promise((resolve, reject) => {
                const xhr = new XMLHttpRequest();
                xhr.open('GET', '/api/config', true);
                xhr.onload = () => {
                    if (xhr.status >= 200 && xhr.status < 300) {
                        resolve({ ok: true, json: () => JSON.parse(xhr.responseText) });
                    } else {
                        reject(new Error(`Request failed with status ${xhr.status}`));
                    }
                };
                xhr.onerror = () => reject(new Error('Network error'));
                xhr.send();
            });
        }
        
        console.log('配置请求状态:', response.ok ? '成功' : '失败');
        if (response.ok) {
            const config = await response.json();
            console.log('获取到的配置数据:', config);

            // 更新当前配置显示
            document.getElementById('currentApiKey').textContent = config.apiKey || '未设置';
            document.getElementById('currentCsrfToken').textContent = config.csrfToken || '未设置';
            document.getElementById('currentBaseUrl').textContent = config.baseUrl || '未设置';

            // 填充配置名称输入框
            document.getElementById('profileName').value = config.current_profile || '';

            // 填充API配置输入框
            document.getElementById('apiKey').value = config.apiKey || '';
            document.getElementById('csrfToken').value = config.csrfToken || '';
            document.getElementById('baseUrl').value = config.baseUrl || '';

            // 加载配置列表到下拉选择框
            if (config.api_profiles && typeof config.api_profiles === 'object') {
                console.log('准备加载配置列表:', config.api_profiles);
                loadProfileList(config.api_profiles, config.current_profile);
            } else {
                console.error('api_profiles不是有效的对象:', config.api_profiles);
                showStatus('配置列表格式错误', 'error');
                // 创建一个默认选项
                loadProfileList({}, '');
            }
        } else {
            console.error('配置请求失败');
            showStatus('获取配置失败，请检查网络连接', 'error');
            // 创建一个默认选项
            loadProfileList({}, '');
        }
    } catch (error) {
        console.error('加载配置失败:', error);
        // 检查DOM元素是否存在后再更新
        const currentApiKey = document.getElementById('currentApiKey');
        if (currentApiKey) currentApiKey.textContent = '加载失败';
        
        const currentCsrfToken = document.getElementById('currentCsrfToken');
        if (currentCsrfToken) currentCsrfToken.textContent = '加载失败';
        
        const currentBaseUrl = document.getElementById('currentBaseUrl');
        if (currentBaseUrl) currentBaseUrl.textContent = '加载失败';
        
        showStatus('加载失败: ' + error.message, 'error');
        // 创建一个默认选项
        loadProfileList({}, '');
    }
}
    
    // 加载配置列表到下拉选择框
    function loadProfileList(profiles, currentProfile) {
        console.log('开始加载配置列表...');
        
        // 确保profiles是对象
        if (typeof profiles !== 'object' || profiles === null) {
            profiles = {};
            console.error('profiles不是有效的对象，使用空对象替代');
        }
        
        // 确保currentProfile是字符串
        currentProfile = currentProfile || '';
        
        // 清空现有选项 (兼容Edge的方式)
        while (profileSelect.firstChild) {
            profileSelect.removeChild(profileSelect.firstChild);
        }
        
        // 添加配置选项
        const profileNames = Object.keys(profiles);
        console.log('配置名称列表:', profileNames);
        console.log('当前配置:', currentProfile);
        
        if (profileNames.length === 0) {
            console.warn('没有找到配置文件');
            const option = document.createElement('option');
            option.value = '';
            option.textContent = '无可用配置';
            profileSelect.appendChild(option);
        } else {
            for (let i = 0; i < profileNames.length; i++) {
                const profileName = profileNames[i];
                const option = document.createElement('option');
                option.value = profileName;
                option.textContent = profileName;
                if (profileName === currentProfile) {
                    option.selected = true;
                    console.log('选中配置:', profileName);
                }
                profileSelect.appendChild(option);
                console.log('添加配置选项:', profileName);
            }
        }
        
        // 验证选项是否被正确添加
        console.log('下拉菜单选项数量:', profileSelect.options.length);
        
        // 触发change事件，确保Edge正确更新
        try {
            if (typeof Event === 'function') {
                profileSelect.dispatchEvent(new Event('change'));
            } else {
                // IE/Edge兼容方式
                const event = document.createEvent('Event');
                event.initEvent('change', true, true);
                profileSelect.dispatchEvent(event);
            }
            console.log('成功触发change事件');
        } catch (eventError) {
            console.error('触发change事件失败:', eventError);
        }

        // 额外添加：手动设置selectedIndex确保Edge正确显示选中项
        if (profileSelect.options.length > 0 && currentProfile) {
            for (let i = 0; i < profileSelect.options.length; i++) {
                if (profileSelect.options[i].value === currentProfile) {
                    profileSelect.selectedIndex = i;
                    console.log('手动设置选中项索引:', i);
                    break;
                }
            }
        }
    }
    
    // 显示状态消息
function showStatus(message, type) {
    // 检查是否在正确的页面中加载
    const statusMessage = document.getElementById('statusMessage');
    if (!statusMessage) {
        console.warn('无法显示状态消息：缺少必要的DOM元素');
        return;
    }
    
    statusMessage.textContent = message;
    statusMessage.className = `status-message status-${type}`;
    statusMessage.style.display = 'block';
    
    // 3秒后隐藏消息
    setTimeout(() => {
        statusMessage.style.display = 'none';
    }, 3000);
}

// 暴露关键函数为全局函数，便于测试
window.loadConfigData = loadConfigData;
});