(function (global, factory) {
  typeof exports === 'object' && typeof module !== 'undefined' ? factory(exports) :
  typeof define === 'function' && define.amd ? define(['exports'], factory) :
  (global = typeof globalThis !== 'undefined' ? globalThis : global || self, factory(global.TK = {}));
})(this, (function (exports) { 'use strict';

  /**
   * Tracker - 通用JS埋点SDK
   * 支持: 页面浏览、用户行为、性能监控、错误收集、自定义事件
   */
  class Tracker {
    constructor(config = {}) {
      // 默认配置
      this.defaultConfig = {
        appId: '', // 应用ID
        endpoint: '', // 上报地址
        autoTrack: {
          pageView: true, // 自动跟踪页面浏览
          click: false, // 自动跟踪点击事件
          performance: true, // 自动跟踪性能
          error: true, // 自动跟踪错误
          jsError: true, // JS错误
          resourceError: true, // 资源加载错误
          ajaxError: false // AJAX错误
        },
        sampling: 1, // 采样率 0-1
        batch: {
          enabled: true, // 开启批量上报
          size: 10, // 批量大小
          timeout: 5000 // 批量上报延迟(ms)
        },
        beforeSend: null, // 发送前回调
        debug: false // 调试模式
      };

      // 合并配置
      this.config = { ...this.defaultConfig, ...config };
      
      // 数据队列
      this.queue = [];
      
      // 批量上报定时器
      this.batchTimer = null;
      
      // 会话ID
      this.sessionId = this.generateSessionId();
      
      // 用户ID (优先从本地存储读取)
      this.userId = this.getUserId();
      
      // 页面信息
      this.pageInfo = this.getPageInfo();
      
      // 设备信息
      this.deviceInfo = this.getDeviceInfo();
      
      // 初始化
      this.init();
    }

    /**
     * 初始化
     */
    init() {
      // 初始化队列
      this.loadQueueFromStorage();
      
      // 初始化自动跟踪
      if (this.config.autoTrack.pageView) {
        this.trackPageView();
      }
      
      if (this.config.autoTrack.click) {
        this.trackClicks();
      }
      
      if (this.config.autoTrack.performance) {
        this.trackPerformance();
      }
      
      if (this.config.autoTrack.error) {
        this.trackErrors();
      }
      
      // 页面卸载时上报
      this.bindBeforeUnload();
      
      // 定期上报
      this.setupPeriodicFlush();
      
      this.log('SDK 初始化完成');
    }

    /**
     * 生成会话ID
     */
    generateSessionId() {
      const timestamp = Date.now();
      const random = Math.random().toString(36).substr(2, 9);
      return `${timestamp}_${random}`;
    }

    /**
     * 获取/生成用户ID
     */
    getUserId() {
      const storageKey = 'tracker_user_id';
      let userId = localStorage.getItem(storageKey);
      
      if (!userId) {
        // 生成唯一用户ID
        userId = 'user_' + Math.random().toString(36).substr(2, 9) + 
                 Date.now().toString(36);
        localStorage.setItem(storageKey, userId);
      }
      
      return userId;
    }

    /**
     * 获取页面信息
     */
    getPageInfo() {
      return {
        url: window.location.href,
        path: window.location.pathname,
        title: document.title,
        referrer: document.referrer || '',
        query: window.location.search,
        hash: window.location.hash
      };
    }

    /**
     * 获取设备信息
     */
    getDeviceInfo() {
      const ua = navigator.userAgent;
      
      // 浏览器检测
      const browserInfo = this.parseUserAgent(ua);
      
      return {
        userAgent: ua,
        platform: navigator.platform,
        language: navigator.language,
        screen: {
          width: screen.width,
          height: screen.height,
          colorDepth: screen.colorDepth
        },
        viewport: {
          width: window.innerWidth,
          height: window.innerHeight
        },
        ...browserInfo
      };
    }

    /**
     * 解析UserAgent
     */
    parseUserAgent(ua) {
      const result = {
        browser: 'Unknown',
        version: '',
        os: 'Unknown',
        device: 'Desktop'
      };

      // 浏览器检测
      const browserPatterns = [
        { name: 'Chrome', pattern: /Chrome\/([\d.]+)/ },
        { name: 'Firefox', pattern: /Firefox\/([\d.]+)/ },
        { name: 'Safari', pattern: /Version\/([\d.]+).*Safari/ },
        { name: 'Edge', pattern: /Edg\/([\d.]+)/ },
        { name: 'IE', pattern: /MSIE ([\d.]+)/ }
      ];

      // 操作系统检测
      const osPatterns = [
        { name: 'Windows', pattern: /Windows NT ([\d.]+)/ },
        { name: 'Mac OS', pattern: /Mac OS X ([\d_]+)/ },
        { name: 'iOS', pattern: /(iPhone|iPad|iPod).*OS ([\d_]+)/ },
        { name: 'Android', pattern: /Android ([\d.]+)/ },
        { name: 'Linux', pattern: /Linux/ }
      ];

      // 设备检测
      if (/Mobi|Android|iPhone|iPad/i.test(ua)) {
        result.device = 'Mobile';
      } else if (/Tablet|iPad/i.test(ua)) {
        result.device = 'Tablet';
      }

      // 匹配浏览器
      for (const { name, pattern } of browserPatterns) {
        const match = ua.match(pattern);
        if (match) {
          result.browser = name;
          result.version = match[1];
          break;
        }
      }

      // 匹配操作系统
      for (const { name, pattern } of osPatterns) {
        const match = ua.match(pattern);
        if (match) {
          result.os = name + (match[1] ? ' ' + match[1].replace(/_/g, '.') : '');
          break;
        }
      }

      return result;
    }

    /**
     * 构建基础数据
     */
    buildBaseData() {
      return {
        // 基础信息
        app_id: this.config.appId,
        user_id: this.userId,
        session_id: this.sessionId,
        
        // 页面信息
        page_url: this.pageInfo.url,
        page_path: this.pageInfo.path,
        page_title: this.pageInfo.title,
        referrer: this.pageInfo.referrer,
        
        // 设备信息
        user_agent: this.deviceInfo.userAgent,
        browser: this.deviceInfo.browser,
        browser_version: this.deviceInfo.version,
        os: this.deviceInfo.os,
        device: this.deviceInfo.device,
        screen: this.deviceInfo.screen,
        viewport: this.deviceInfo.viewport,
        language: this.deviceInfo.language,
        
        // 时间信息
        timestamp: Date.now(),
        local_time: new Date().toISOString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
      };
    }

    /**
     * 发送事件
     */
    track(eventType, eventData = {}, immediate = false) {
      // 采样检查
      if (!this.shouldSample()) {
        return;
      }

      // 构建完整数据
      const data = {
        ...this.buildBaseData(),
        event_type: eventType,
        event_data: eventData
      };

      // 发送前回调
      if (typeof this.config.beforeSend === 'function') {
        const result = this.config.beforeSend(data);
        if (result === false) {
          this.log('发送被 beforeSend 回调阻止');
          return;
        }
        if (result && typeof result === 'object') {
          Object.assign(data, result);
        }
      }

      // 根据配置决定上报方式
      if (immediate || !this.config.batch.enabled) {
        this.sendImmediately(data);
      } else {
        this.addToQueue(data);
      }

      this.log(`事件已记录: ${eventType}`, data);
    }

    /**
     * 采样检查
     */
    shouldSample() {
      return Math.random() <= this.config.sampling;
    }

    /**
     * 添加到队列
     */
    addToQueue(data) {
      this.queue.push(data);
      this.saveQueueToStorage();
      
      // 达到批量大小立即发送
      if (this.queue.length >= this.config.batch.size) {
        this.flush();
      } 
      // 设置延迟发送定时器
      else if (!this.batchTimer) {
        this.batchTimer = setTimeout(() => {
          this.flush();
        }, this.config.batch.timeout);
      }
    }

    /**
     * 立即发送
     */
    sendImmediately(data) {
      this.sendData([data]);
    }

    /**
     * 发送数据
     */
    sendData(dataArray) {
      if (!this.config.endpoint) {
        console.error('Tracker: 请配置上报地址 endpoint');
        return;
      }

      const sendData = {
        events: dataArray,
        batch_size: dataArray.length,
        batch_id: Date.now() + '_' + Math.random().toString(36).substr(2, 9)
      };

      // 使用 sendBeacon 或 fetch
      if (navigator.sendBeacon && dataArray.length === 1) {
        // sendBeacon 适合小数据量和页面卸载场景
        const blob = new Blob([JSON.stringify(sendData)], { type: 'application/json' });
        const success = navigator.sendBeacon(this.config.endpoint, blob);
        
        if (success) {
          this.log('数据通过 sendBeacon 发送成功');
        } else {
          this.log('sendBeacon 发送失败，使用 fetch 重试');
          this.sendByFetch(sendData);
        }
      } else {
        this.sendByFetch(sendData);
      }
    }

    /**
     * 使用 Fetch 发送
     */
    sendByFetch(data) {
      fetch(this.config.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tracker-SDK': '1.0.0'
        },
        body: JSON.stringify(data),
        keepalive: true // 确保请求在页面卸载后继续
      })
      .then(response => {
        if (response.ok) {
          this.log('数据发送成功', data);
        } else {
          throw new Error(`HTTP ${response.status}`);
        }
      })
      .catch(error => {
        console.error('Tracker: 数据发送失败', error);
        // 发送失败，将数据存回本地存储
        this.saveFailedData(data.events);
      });
    }

    /**
     * 刷新队列（发送队列中的所有数据）
     */
    flush() {
      if (this.queue.length === 0) {
        return;
      }

      const dataToSend = [...this.queue];
      this.queue = [];
      this.clearQueueStorage();
      
      if (this.batchTimer) {
        clearTimeout(this.batchTimer);
        this.batchTimer = null;
      }
      
      this.sendData(dataToSend);
    }

    /**
     * 保存失败的数据
     */
    saveFailedData(events) {
      const failedKey = 'tracker_failed_data';
      const maxFailedItems = 50;
      
      let failedData = JSON.parse(localStorage.getItem(failedKey) || '[]');
      failedData = [...failedData, ...events];
      
      // 限制存储数量
      if (failedData.length > maxFailedItems) {
        failedData = failedData.slice(-maxFailedItems);
      }
      
      localStorage.setItem(failedKey, JSON.stringify(failedData));
      this.log(`失败数据已保存，共 ${failedData.length} 条`);
    }

    /**
     * 从本地存储加载队列
     */
    loadQueueFromStorage() {
      try {
        const stored = localStorage.getItem('tracker_queue');
        if (stored) {
          this.queue = JSON.parse(stored);
          this.log(`从本地存储加载了 ${this.queue.length} 条待发送数据`);
        }
      } catch (e) {
        console.error('Tracker: 加载本地队列失败', e);
      }
    }

    /**
     * 保存队列到本地存储
     */
    saveQueueToStorage() {
      try {
        localStorage.setItem('tracker_queue', JSON.stringify(this.queue));
      } catch (e) {
        console.error('Tracker: 保存队列到本地存储失败', e);
      }
    }

    /**
     * 清空本地存储的队列
     */
    clearQueueStorage() {
      localStorage.removeItem('tracker_queue');
    }

    /**
     * 绑定页面卸载事件
     */
    bindBeforeUnload() {
      window.addEventListener('beforeunload', () => {
        if (this.queue.length > 0) {
          this.flush();
        }
      });

      // visibilitychange 事件处理
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          this.flush();
        }
      });
    }

    /**
     * 设置定期刷新
     */
    setupPeriodicFlush() {
      // 每分钟检查一次
      setInterval(() => {
        if (this.queue.length > 0) {
          this.flush();
        }
      }, 60000);
    }

    /*********************
     * 自动跟踪方法
     *********************/

    /**
     * 跟踪页面浏览
     */
    trackPageView() {
      // 初始页面浏览
      this.track('page_view', {
        ...this.pageInfo,
        performance: this.getPerformanceMetrics()
      });

      // SPA 路由变化监听
      if (window.history && window.history.pushState) {
        const originalPushState = history.pushState;
        const originalReplaceState = history.replaceState;

        // 重写 pushState
        history.pushState = function(...args) {
          originalPushState.apply(this, args);
          this.trackPageView();
        }.bind(this);

        // 重写 replaceState
        history.replaceState = function(...args) {
          originalReplaceState.apply(this, args);
          this.trackPageView();
        }.bind(this);

        // 监听 popstate
        window.addEventListener('popstate', () => {
          setTimeout(() => {
            this.trackPageView();
          }, 100);
        });
      }
    }

    /**
     * 跟踪点击事件
     */
    trackClicks() {
      document.addEventListener('click', (e) => {
        const target = e.target;
        const clickData = {
          target: target.tagName.toLowerCase(),
          id: target.id || '',
          class: target.className || '',
          text: this.truncateText(target.textContent || '', 50),
          xpath: this.getElementXPath(target),
          position: { x: e.clientX, y: e.clientY }
        };

        this.track('click', clickData);
      }, true);
    }

    /**
     * 跟踪性能指标
     */
    trackPerformance() {
      // 等待页面加载完成
      if (document.readyState === 'complete') {
        this.sendPerformanceData();
      } else {
        window.addEventListener('load', () => {
          // 延迟获取性能数据，确保所有资源加载完成
          setTimeout(() => {
            this.sendPerformanceData();
          }, 0);
        });
      }
    }

    /**
     * 获取性能指标
     */
    getPerformanceMetrics() {
      if (!window.performance || !performance.timing) {
        return null;
      }

      const timing = performance.timing;
      const navigationStart = timing.navigationStart;

      const metrics = {
        // 关键时间点
        dns_lookup: timing.domainLookupEnd - timing.domainLookupStart,
        tcp_connect: timing.connectEnd - timing.connectStart,
        request_response: timing.responseEnd - timing.requestStart,
        dom_parse: timing.domComplete - timing.domLoading,
        dom_ready: timing.domContentLoadedEventEnd - navigationStart,
        page_load: timing.loadEventEnd - navigationStart,
        
        // 白屏时间
        first_paint: null,
        first_contentful_paint: null
      };

      // 获取 FP 和 FCP
      const paintEntries = performance.getEntriesByType('paint');
      paintEntries.forEach(entry => {
        if (entry.name === 'first-paint') {
          metrics.first_paint = entry.startTime;
        }
        if (entry.name === 'first-contentful-paint') {
          metrics.first_contentful_paint = entry.startTime;
        }
      });

      // 获取资源加载时间
      const resources = performance.getEntriesByType('resource');
      if (resources.length > 0) {
        metrics.resource_count = resources.length;
        metrics.resource_load_time = resources.reduce((sum, res) => sum + res.duration, 0) / resources.length;
      }

      return metrics;
    }

    /**
     * 发送性能数据
     */
    sendPerformanceData() {
      const metrics = this.getPerformanceMetrics();
      if (metrics) {
        this.track('performance', metrics);
      }
    }

    /**
     * 跟踪错误
     */
    trackErrors() {
      // JavaScript 错误
      if (this.config.autoTrack.jsError) {
        window.addEventListener('error', (event) => {
          this.trackError({
            type: 'js_error',
            message: event.message,
            filename: event.filename,
            lineno: event.lineno,
            colno: event.colno,
            error: event.error ? event.error.toString() : ''
          }, true);
        }, true);

        // Promise 错误
        window.addEventListener('unhandledrejection', (event) => {
          this.trackError({
            type: 'promise_error',
            reason: event.reason ? event.reason.toString() : 'Unknown'
          }, true);
        });
      }

      // 资源加载错误
      if (this.config.autoTrack.resourceError) {
        window.addEventListener('error', (event) => {
          const target = event.target;
          if (target && (target.tagName === 'IMG' || target.tagName === 'SCRIPT' || 
                        target.tagName === 'LINK' || target.tagName === 'VIDEO' || 
                        target.tagName === 'AUDIO')) {
            this.trackError({
              type: 'resource_error',
              tag_name: target.tagName,
              src: target.src || target.href,
              id: target.id || ''
            }, true);
          }
        }, true);
      }

      // AJAX/Fetch 错误 (需要重写)
      if (this.config.autoTrack.ajaxError) {
        this.interceptAjaxErrors();
      }
    }

    /**
     * 拦截 AJAX 错误
     */
    interceptAjaxErrors() {
      // 保存原始方法
      const originalFetch = window.fetch;
      const originalXHROpen = XMLHttpRequest.prototype.open;
      const originalXHRSend = XMLHttpRequest.prototype.send;

      // 拦截 fetch
      if (originalFetch) {
        window.fetch = function(...args) {
          return originalFetch.apply(this, args).then(response => {
            if (!response.ok) {
              this.trackError({
                type: 'fetch_error',
                url: args[0],
                status: response.status,
                status_text: response.statusText
              }, true);
            }
            return response;
          }).catch(error => {
            this.trackError({
              type: 'fetch_error',
              url: args[0],
              error: error.toString()
            }, true);
            throw error;
          });
        }.bind(this);
      }

      // 拦截 XMLHttpRequest
      if (originalXHROpen && originalXHRSend) {
        XMLHttpRequest.prototype.open = function(...args) {
          this._tracker_url = args[1]; // 保存请求URL
          return originalXHROpen.apply(this, args);
        };

        XMLHttpRequest.prototype.send = function(...args) {
          const originalOnReadyStateChange = this.onreadystatechange;
          
          this.onreadystatechange = function() {
            if (this.readyState === 4 && this.status >= 400) {
              this.trackError({
                type: 'xhr_error',
                url: this._tracker_url,
                status: this.status,
                status_text: this.statusText
              }, true);
            }
            
            if (originalOnReadyStateChange) {
              originalOnReadyStateChange.apply(this, args);
            }
          }.bind(this);
          
          return originalXHRSend.apply(this, args);
        };
      }
    }

    /**
     * 跟踪错误
     */
    trackError(errorData, immediate = true) {
      this.track('error', errorData, immediate);
    }

    /*********************
     * 公共API方法
     *********************/

    /**
     * 页面浏览
     */
    pageView(pageData = {}) {
      this.track('page_view', {
        ...this.pageInfo,
        ...pageData
      });
    }

    /**
     * 自定义事件
     */
    event(eventName, eventData = {}) {
      this.track('custom_event', {
        event_name: eventName,
        ...eventData
      });
    }

    /**
     * 用户行为
     */
    action(actionType, actionData = {}) {
      this.track('user_action', {
        action_type: actionType,
        ...actionData
      });
    }

    /**
     * 设置用户属性
     */
    setUserProfile(profile) {
      const storageKey = 'tracker_user_profile';
      let existingProfile = {};
      
      try {
        const stored = localStorage.getItem(storageKey);
        if (stored) {
          existingProfile = JSON.parse(stored);
        }
      } catch (e) {
        console.error('Tracker: 读取用户属性失败', e);
      }
      
      const newProfile = { ...existingProfile, ...profile };
      localStorage.setItem(storageKey, JSON.stringify(newProfile));
      
      // 上报用户属性更新
      this.track('user_profile', newProfile);
    }

    /**
     * 获取用户属性
     */
    getUserProfile() {
      const storageKey = 'tracker_user_profile';
      try {
        const stored = localStorage.getItem(storageKey);
        return stored ? JSON.parse(stored) : {};
      } catch (e) {
        console.error('Tracker: 获取用户属性失败', e);
        return {};
      }
    }

    /**
     * 手动上报队列数据
     */
    manualFlush() {
      this.flush();
    }

    /**
     * 清空队列
     */
    clearQueue() {
      this.queue = [];
      this.clearQueueStorage();
      if (this.batchTimer) {
        clearTimeout(this.batchTimer);
        this.batchTimer = null;
      }
      this.log('队列已清空');
    }

    /**
     * 更新配置
     */
    updateConfig(newConfig) {
      this.config = { ...this.config, ...newConfig };
      this.log('配置已更新', this.config);
    }

    /*********************
     * 工具方法
     *********************/

    /**
     * 获取元素的XPath
     */
    getElementXPath(element) {
      if (element.id !== '') {
        return `//*[@id="${element.id}"]`;
      }
      if (element === document.body) {
        return '/html/body';
      }

      const siblings = element.parentNode ? element.parentNode.children : [];
      let index = 1;
      for (let i = 0; i < siblings.length; i++) {
        const sibling = siblings[i];
        if (sibling === element) {
          return `${this.getElementXPath(element.parentNode)}/${element.tagName.toLowerCase()}[${index}]`;
        }
        if (sibling.nodeType === 1 && sibling.tagName === element.tagName) {
          index++;
        }
      }
      
      return '';
    }

    /**
     * 截断文本
     */
    truncateText(text, maxLength) {
      if (text.length <= maxLength) return text;
      return text.substr(0, maxLength) + '...';
    }

    /**
     * 日志记录
     */
    log(...args) {
      if (this.config.debug) {
        console.log('[Tracker]', ...args);
      }
    }
  }

  exports.Tracker = Tracker;

}));
