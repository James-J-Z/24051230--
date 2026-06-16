class TodoApp {
    constructor() {
        this.baseUrl = 'http://localhost:3000';
        this.currentStatus = '';
        this.pageSize = 10;
        this.token = localStorage.getItem('token');
        this.user = JSON.parse(localStorage.getItem('user') || 'null');
        this.init();
    }

    init() {
        this.bindEvents();
        this.checkAuth();
    }

    checkAuth() {
        if (this.token && this.user) {
            this.verifyToken();
        } else {
            this.showLoginModal();
        }
    }

    async verifyToken() {
        try {
            const response = await this.makeAuthenticatedRequest(`${this.baseUrl}/me`);
            
            if (response.ok) {
                this.showMainApp();
            } else {
                throw new Error('Token验证失败');
            }
        } catch (error) {
            console.error('Token验证失败:', error);
            this.showLoginModal();
        }
    }

    bindEvents() {
        // === 登录注册相关事件 ===
        const loginForm = document.getElementById('loginForm');
        const registerForm = document.getElementById('registerForm');
        const showRegister = document.getElementById('showRegister');
        const showLogin = document.getElementById('showLogin');

        if (loginForm) {
            loginForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.login();
            });
        }

        if (registerForm) {
            registerForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.register();
            });
        }

        if (showRegister) {
            showRegister.addEventListener('click', () => {
                this.showRegisterModal();
            });
        }

        if (showLogin) {
            showLogin.addEventListener('click', () => {
                this.showLoginModal();
            });
        }

        // === Todo 相关事件 ===
        const addTodoForm = document.getElementById('addTodoForm');
        const editTodoForm = document.getElementById('editTodoForm');
        const pageSize = document.getElementById('pageSize');
        const searchId = document.getElementById('searchId');

        if (addTodoForm) {
            addTodoForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.addTodo();
            });
        }

        if (editTodoForm) {
            editTodoForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.updateTodo();
            });
        }

        if (pageSize) {
            pageSize.addEventListener('change', (e) => {
                this.pageSize = parseInt(e.target.value);
                this.loadTodos();
            });
        }

        // 过滤器按钮
        document.querySelectorAll('.filter-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const status = e.target.dataset.status;
                this.setActiveFilter(status, e.target);
            });
        });

        // 模态框关闭按钮
        document.querySelectorAll('.close').forEach(btn => {
            btn.addEventListener('click', () => {
                this.closeModal();
            });
        });

        // 点击模态框外部关闭
        const editModal = document.getElementById('editModal');
        if (editModal) {
            editModal.addEventListener('click', (e) => {
                if (e.target.id === 'editModal') {
                    this.closeModal();
                }
            });
        }

        if (searchId) {
            searchId.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    this.searchById();
                }
            });
        }
    }

    // 统一的认证请求方法
    async makeAuthenticatedRequest(url, options = {}) {
    // 1. 确保从本地存储获取最新的 token
    const token = localStorage.getItem('token');
    
    if (!token && !url.includes('/login') && !url.includes('/register')) {
        this.handleAuthError();
        throw new Error('用户未登录');
    }

    // 2. 深度合并 Headers，防止 options.headers 覆盖掉 Authorization
    const headers = {
        'Content-Type': 'application/json',
        ...options.headers // 保留传入的自定义 header
    };

    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    const finalOptions = { 
        ...options,
        headers: headers 
    };
    
    // 3. 统一处理 body 序列化
    if (finalOptions.body && typeof finalOptions.body === 'object' && !(finalOptions.body instanceof FormData)) {
        finalOptions.body = JSON.stringify(finalOptions.body);
    }

    try {
        const response = await fetch(url, finalOptions);
        
        if (response.status === 401) {
            this.handleAuthError();
            return response; // 返回让上层处理
        }

        return response;
    } catch (error) {
        console.error('Fetch Error:', error);
        throw error;
    }
}

    handleAuthError() {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        this.token = null;
        this.user = null;
        this.showLoginModal();
        alert('登录已过期，请重新登录');
    }

    async refreshCaptcha(type) {
        try {
            const response = await fetch(`${this.baseUrl}/captcha?t=${Date.now()}`);
            const svg = await response.text();
        
            // 关键：从 Header 中获取后端生成的 UUID Key
            const captchaKey = response.headers.get('X-Captcha-Key');
        
            // 将 Key 绑定到对应的 DOM 元素或 class 属性上，方便提交时读取
            const containerId = type === 'login' ? 'loginCaptchaImg' : 'regCaptchaImg';
            const container = document.getElementById(containerId);
            container.innerHTML = svg;
            container.dataset.captchaKey = captchaKey; // 存入 dataset
        } catch (error) {
            console.error('获取验证码失败', error);
        }
    }

    async login() {
        const username = document.getElementById('username').value.trim();
        const password = document.getElementById('password').value;
        const captcha = document.getElementById('loginCaptcha').value; // 获取验证码
        const captchaKey = document.getElementById('loginCaptchaImg').dataset.captchaKey;

        if (!username || !password || !captcha) {
            alert('请填写完整信息');
            return;
        }

        this.showLoading(true, 'loginModal');

        try {
            const response = await fetch(`${this.baseUrl}/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password, captcha, captchaKey}) // 发送
            });

            const result = await response.json();

            if (response.ok) {
                this.token = result.token;
                this.user = result.user;
                
                localStorage.setItem('token', this.token);
                localStorage.setItem('user', JSON.stringify(this.user));
                
                this.showMainApp();
                alert('登录成功！');
            } else {
                throw new Error(result.msg);
            }
        } catch (error) {
            this.refreshCaptcha('login'); // 失败后必须刷新验证码
            alert(`登录失败: ${error.message}`);
        } finally {
            this.showLoading(false, 'loginModal');
        }
    }

    async register() {
        const username = document.getElementById('regUsername').value.trim();
        const password = document.getElementById('regPassword').value;
        const confirmPassword = document.getElementById('confirmPassword').value;
    
        // --- 新增：获取注册页面验证码输入框的值 ---
        const captcha = document.getElementById('regCaptcha').value.trim();
        const captchaKey = document.getElementById('regCaptchaImg').dataset.captchaKey;

        if (!username || !password) {
            alert('请输入用户名和密码');
            return;
        }

        if (username.length < 3) {
            alert('用户名至少需要3位字符');
            return;
        }

        if (password.length < 6) {
            alert('密码至少需要6位字符');
            return;
        }

        if (password !== confirmPassword) {
            alert('两次输入的密码不一致');
            return;
        }

        // --- 新增：非空判断 ---
        if (!captcha) {
            alert('请输入验证码');
            return;
        }

        this.showLoading(true, 'registerModal');

        try {
            const response = await fetch(`${this.baseUrl}/register`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                // 此时 captcha 变量已经有值了，会发送给后端
                body: JSON.stringify({ username, password, captcha, captchaKey})
            });

            const result = await response.json();

            if (response.ok) {
                alert('注册成功！请登录');
                this.showLoginModal();
                document.getElementById('loginForm').reset();
            } else {
                // --- 新增：如果后端返回错误（如验证码错），刷新验证码图片 ---
                this.refreshCaptcha('register');
                throw new Error(result.msg);
            }
        } catch (error) {
            console.error('注册失败:', error);
            alert(`注册失败: ${error.message}`);
            // 发生异常时也尝试刷新验证码
            this.refreshCaptcha('register');
        } finally {
            this.showLoading(false, 'registerModal');
        }
    }

    logout() {
        if (confirm('确定要退出登录吗？')) {
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            this.token = null;
            this.user = null;
            this.showLoginModal();
        }
    }

    showLoginModal() {
        document.getElementById('loginModal').style.display = 'flex';
        document.getElementById('registerModal').style.display = 'none';
        document.getElementById('mainContainer').style.display = 'none';
        if (document.getElementById('loginForm')) {
            document.getElementById('loginForm').reset();
        }
        this.refreshCaptcha('login');
    }

    showRegisterModal() {
        document.getElementById('loginModal').style.display = 'none';
        document.getElementById('registerModal').style.display = 'flex';
        document.getElementById('registerForm').reset();
        this.refreshCaptcha('register');
    }

    closeRegisterModal() {
        document.getElementById('registerModal').style.display = 'none';
        document.getElementById('loginModal').style.display = 'flex';
    }

    showMainApp() {
        document.getElementById('loginModal').style.display = 'none';
        document.getElementById('registerModal').style.display = 'none';
        document.getElementById('mainContainer').style.display = 'block';
        
        // 显示用户信息
        if (this.user && document.getElementById('welcomeText')) {
            document.getElementById('welcomeText').textContent = `欢迎，${this.user.username}`;
        }
        
        // 加载todo列表
        this.loadTodos();
    }

    // app.js 示例修改
// 修改 loadTodos 增加对搜索框的实时读取
async loadTodos(page = 1) {
    // 假设你有一个搜索输入框 id="searchInput"
    const searchTerm = document.getElementById('searchInput')?.value || '';
    
    try {
        const url = `${this.baseUrl}/todos?page=${page}&size=${this.pageSize}&content=${searchTerm}&status=${this.currentStatus}`;
        const response = await this.makeAuthenticatedRequest(url);
        const result = await response.json();

        const todos = result.data || []; 
        this.renderTodos(todos);
        this.updateStats(result.total || 0);
        
        // 如果有分页组件，记得更新当前页码 UI
        this.currentPage = page; 
    } catch (error) {
        console.error('加载失败:', error);
    }
}

    renderTodos(todos) {
        const tbody = document.getElementById('todoBody');
        const emptyState = document.getElementById('emptyState');
        
        if (!tbody) return;
        
        if (!todos || todos.length === 0) {
            tbody.innerHTML = '';
            if (emptyState) emptyState.style.display = 'block';
            return;
        }
        
        if (emptyState) emptyState.style.display = 'none';
        
        tbody.innerHTML = todos.map(todo => `
            <tr>
                <td>${todo.id}</td>
                <td>${this.escapeHtml(todo.content)}</td>
                <td>${todo.deadline ? this.formatDateTime(todo.deadline) : '无'}</td>
                <td>
                    <span class="status status-${todo.status}">
                        ${this.getStatusText(todo.status)}
                    </span>
                    <span class="db-value">${todo.status}</span>
                </td>
                <td>${this.formatDateTime(todo.created_at)}</td>
                <td>
                    <div class="actions">
                        <button class="action-btn edit-btn" onclick="todoApp.editTodo(${todo.id})">
                            <i class="fas fa-edit"></i> 编辑
                        </button>
                        <button class="action-btn delete-btn" onclick="todoApp.deleteTodo(${todo.id})">
                            <i class="fas fa-trash"></i> 删除
                        </button>
                        <button class="action-btn view-btn" onclick="todoApp.viewTodoDetail(${todo.id})">
                            <i class="fas fa-eye"></i> 查看
                        </button>
                    </div>
                </td>
            </tr>
        `).join('');
    }

    async searchById() {
        const searchId = document.getElementById('searchId').value.trim();
        
        if (!searchId) {
            alert('请输入要查询的任务ID');
            return;
        }
        
        if (!this.token) {
            alert('请先登录');
            this.showLoginModal();
            return;
        }
        
        this.showLoading(true);
        
        try {
            const response = await this.makeAuthenticatedRequest(`${this.baseUrl}/todos/${searchId}`);
            
            if (!response.ok) {
                if (response.status === 404) {
                    this.showSearchResult(null, '未找到ID为 ' + searchId + ' 的任务');
                    return;
                }
                throw new Error(`HTTP错误: ${response.status}`);
            }
            
            const todo = await response.json();
            this.showSearchResult(todo);
            
        } catch (error) {
            console.error('查询失败:', error);
            alert(`查询失败: ${error.message}`);
        } finally {
            this.showLoading(false);
        }
    }

    showSearchResult(todo, errorMessage = null) {
        const resultCard = document.getElementById('searchResultCard');
        const resultContent = document.getElementById('searchResultContent');
        
        if (!resultCard || !resultContent) return;
        
        if (errorMessage) {
            resultContent.innerHTML = `
                <div class="no-result">
                    <i class="fas fa-exclamation-circle"></i>
                    <p>${errorMessage}</p>
                </div>
            `;
        } else if (todo) {
            resultContent.innerHTML = `
                <div class="search-result-item">
                    <h4>任务详情 (ID: ${todo.id})</h4>
                    <div class="search-result-label">内容:</div>
                    <div class="search-result-value">${this.escapeHtml(todo.content)}</div>
                    
                    <div class="search-result-label">截止日期:</div>
                    <div class="search-result-value">${todo.deadline ? this.formatDateTime(todo.deadline) : '无'}</div>
                    
                    <div class="search-result-label">状态:</div>
                    <div class="search-result-value">
                        <span class="status status-${todo.status}">
                            ${this.getStatusText(todo.status)} (${todo.status})
                        </span>
                    </div>
                    
                    <div class="search-result-label">创建时间:</div>
                    <div class="search-result-value">${this.formatDateTime(todo.created_at)}</div>
                    
                    <div class="search-result-label">操作:</div>
                    <div class="search-result-value">
                        <button class="action-btn edit-btn" onclick="todoApp.editTodo(${todo.id})" style="margin-right: 5px;">
                            <i class="fas fa-edit"></i> 编辑
                        </button>
                        <button class="action-btn delete-btn" onclick="todoApp.deleteTodo(${todo.id})">
                            <i class="fas fa-trash"></i> 删除
                        </button>
                    </div>
                </div>
            `;
        }
        
        resultCard.style.display = 'block';
        resultCard.scrollIntoView({ behavior: 'smooth' });
    }

    async viewTodoDetail(id) {
        if (!this.token) {
            alert('请先登录');
            this.showLoginModal();
            return;
        }

        try {
            const response = await this.makeAuthenticatedRequest(`${this.baseUrl}/todos/${id}`);
            
            if (!response.ok) {
                throw new Error(`HTTP错误: ${response.status}`);
            }
            
            const todo = await response.json();
            this.showSearchResult(todo);
            
        } catch (error) {
            console.error('查看详情失败:', error);
            alert(`查看详情失败: ${error.message}`);
        }
    }

    hideSearchResult() {
        const resultCard = document.getElementById('searchResultCard');
        const searchId = document.getElementById('searchId');
        if (resultCard) resultCard.style.display = 'none';
        if (searchId) searchId.value = '';
    }

    async addTodo() {
        const content = document.getElementById('content').value.trim();
        const deadline = document.getElementById('deadline').value;
        
        if (!content) {
            alert('请输入任务内容');
            return;
        }
        
        if (!this.token) {
            alert('请先登录');
            this.showLoginModal();
            return;
        }
        
        try {
            const response = await this.makeAuthenticatedRequest(`${this.baseUrl}/todos`, {
                method: 'POST',
                body: {
                    content: content,
                    deadline: deadline || null
                }
            });
            
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.msg || '添加失败');
            }
            
            const result = await response.json();
            
            alert('添加成功！任务ID: ' + result.id);
            document.getElementById('addTodoForm').reset();
            this.loadTodos();
            
        } catch (error) {
            console.error('添加失败:', error);
            alert(`添加失败: ${error.message}`);
        }
    }

    async editTodo(id) {
        if (!this.token) {
            alert('请先登录');
            this.showLoginModal();
            return;
        }

        try {
            const response = await this.makeAuthenticatedRequest(`${this.baseUrl}/todos/${id}`);
            
            if (!response.ok) {
                if (response.status === 404) {
                    throw new Error('任务不存在');
                }
                throw new Error(`HTTP错误: ${response.status}`);
            }
            
            const todo = await response.json();
            
            document.getElementById('editId').value = todo.id;
            document.getElementById('editContent').value = todo.content;
            
            if (todo.deadline) {
                const date = new Date(todo.deadline);
                if (!isNaN(date.getTime())) {
                    const localDateTime = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
                        .toISOString()
                        .slice(0, 16);
                    document.getElementById('editDeadline').value = localDateTime;
                } else {
                    document.getElementById('editDeadline').value = '';
                }
            } else {
                document.getElementById('editDeadline').value = '';
            }
            
            document.getElementById('editStatus').value = todo.status.toString();
            
            this.openModal();
        } catch (error) {
            console.error('获取详情失败:', error);
            alert(`获取任务详情失败: ${error.message}`);
        }
    }

    async updateTodo() {
        const id = document.getElementById('editId').value;
        const content = document.getElementById('editContent').value.trim();
        const deadline = document.getElementById('editDeadline').value;
        const status = document.getElementById('editStatus').value;
        
        if (!content) {
            alert('请输入任务内容');
            return;
        }
        
        if (status !== '0' && status !== '1') {
            alert('状态值无效，必须为0或1');
            return;
        }
        
        if (!this.token) {
            alert('请先登录');
            this.showLoginModal();
            return;
        }
        
        const requestData = {
            content: content,
            status: parseInt(status),
            deadline: deadline || null
        };
        
        try {
            const response = await this.makeAuthenticatedRequest(`${this.baseUrl}/todos/${id}`, {
                method: 'PUT',
                body: requestData
            });
            
            if (response.ok) {
                alert('更新成功！');
                this.closeModal();
                this.loadTodos();
                this.hideSearchResult();
            } else if (response.status === 404) {
                alert('任务不存在或已被删除');
                this.closeModal();
                this.loadTodos();
                this.hideSearchResult();
            } else {
                const errorData = await response.json();
                throw new Error(errorData.msg || `更新失败，状态码: ${response.status}`);
            }
        } catch (error) {
            console.error('更新失败:', error);
            alert(`更新失败: ${error.message}`);
        }
    }

    async deleteTodo(id) {
        if (!confirm('确定要删除这个任务吗？')) {
            return;
        }
        
        if (!this.token) {
            alert('请先登录');
            this.showLoginModal();
            return;
        }
        
        try {
            const response = await this.makeAuthenticatedRequest(`${this.baseUrl}/todos/${id}`, {
                method: 'DELETE'
            });
            
            if (response.ok) {
                const result = await response.json();
                alert(result.msg || '删除成功！');
                this.loadTodos();
                this.hideSearchResult();
            } else {
                const errorData = await response.json();
                throw new Error(errorData.msg || `删除失败，状态码: ${response.status}`);
            }
        } catch (error) {
            console.error('删除失败:', error);
            alert(`删除失败: ${error.message}`);
        }
    }

    setActiveFilter(status, clickedBtn) {
        this.currentStatus = status;
        
        document.querySelectorAll('.filter-btn').forEach(btn => {
            btn.classList.remove('active');
        });
        
        clickedBtn.classList.add('active');
        this.loadTodos();
    }

    openModal() {
        document.getElementById('editModal').style.display = 'flex';
    }

    closeModal() {
        document.getElementById('editModal').style.display = 'none';
        document.getElementById('editTodoForm').reset();
    }

    showLoading(show, modalId = null) {
        let loadingElement;
        
        if (modalId) {
            loadingElement = document.querySelector(`#${modalId} .loading`);
        } else {
            loadingElement = document.getElementById('loading');
        }
        
        if (loadingElement) {
            loadingElement.style.display = show ? 'flex' : 'none';
        }
    }

    getStatusText(status) {
        const statusMap = {
            0: '未完成',
            1: '已完成'
        };
        return statusMap[status] || '未知状态';
    }

    updateDisplayCount(count) {
        const displayCount = document.getElementById('displayCount');
        if (displayCount) displayCount.textContent = count;
    }

    updateStats(total) {
        const totalCount = document.getElementById('totalCount');
        if (totalCount) totalCount.textContent = total;
    }

    formatDateTime(dateTime) {
        if (!dateTime) return '--';
        
        const date = new Date(dateTime);
        if (isNaN(date.getTime())) return '无效日期';
        
        return date.toLocaleString('zh-CN', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        }).replace(/\//g, '-');
    }

    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}

// 初始化应用
const todoApp = new TodoApp();
window.todoApp = todoApp;

// 添加查看按钮的样式
const style = document.createElement('style');
style.textContent = `
    .view-btn {
        background: #e6f7ff;
        color: #1890ff;
    }
    .view-btn:hover {
        background: #bae7ff;
    }
`;
document.head.appendChild(style);