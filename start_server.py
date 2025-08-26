#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
本地开发静态服务器（含反向代理，解决浏览器跨域/CORS 问题）。
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urljoin

try:
    import requests
except Exception as e:
    print("缺少 requests 依赖，请先安装: pip install requests", file=sys.stderr)
    raise


class ProxyingHandler(SimpleHTTPRequestHandler):
    server_version = "DevServer/1.0"
    
    def __init__(self, *args, **kwargs):
        self.config = self._load_config()
        super().__init__(*args, **kwargs)
    
    def _load_config(self):
        config_path = os.path.join(os.path.dirname(__file__), "config.json")
        try:
            with open(config_path, 'r', encoding='utf-8') as f:
                config = json.load(f)
                # 确保配置结构正确
                if "api_profiles" not in config:
                    # 兼容旧配置格式
                    config = {
                        "current_profile": "default",
                        "api_profiles": {
                            "default": config
                        }
                    }
                return config
        except FileNotFoundError:
            return {
                "current_profile": "default",
                "api_profiles": {
                    "default": {
                        "apiKey": "",
                        "csrfToken": "",
                        "baseUrl": "http://172.16.0.114:8080/chat/api"
                    }
                }
            }

    def do_GET(self):
        if self.path == "/api/config":
            return self._serve_config()
        elif self.path.startswith("/proxy"):
            return self._proxy("GET")    
        
        # 调用父类方法完成处理
        return super().do_GET()
    
    def do_POST(self):
        if self.path == "/api/config":
            return self._update_config()
        elif self.path.startswith("/proxy"):
            return self._proxy("POST")
        return super().do_POST()

    def _proxy(self, method: str) -> None:
        # 获取当前选中的配置
        current_profile = self.config.get("current_profile", "default")
        profiles = self.config.get("api_profiles", {})
        current_config = profiles.get(current_profile, {})
        
        target_base = current_config.get("baseUrl", "http://172.16.0.114:8080/chat/api")
        
        # 将 /proxy/... 映射到目标，如 /proxy/open -> {target_base}/open
        upstream_path = self.path[len("/proxy"):]
        if not upstream_path:
            upstream_path = "/"
        upstream_url = urljoin(target_base + "/", upstream_path.lstrip("/"))

        # 读取请求体
        body = None
        if method == "POST":
            length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(length) if length > 0 else None

        # 透传必要请求头
        headers = {
            "accept": self.headers.get("accept", "application/json"),
            "content-type": self.headers.get("content-type", "application/json"),
        }
        # 使用配置中的API密钥和CSRF令牌
        headers["Authorization"] = f"Bearer {current_config.get('apiKey', '')}"
        headers["X-CSRFTOKEN"] = current_config.get("csrfToken", "")
        
        for k in ("authorization", "AUTHORIZATION", "x-api-key", "X-API-Key", "x-csrftoken", "X-CSRFTOKEN"):
            if k in self.headers:
                headers[k] = self.headers[k]

        try:
            resp = requests.request(method, upstream_url, headers=headers, data=body, stream=True, timeout=300)
        except requests.RequestException as e:
            self.send_error(502, f"上游请求失败: {e}")
            return

        try:
            # 透传状态码与部分头
            self.send_response(resp.status_code)
            ct = resp.headers.get("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Type", ct)
            # SSE 需要保持传输流
            if resp.headers.get("Transfer-Encoding"):
                self.send_header("Transfer-Encoding", resp.headers["Transfer-Encoding"])
            self.end_headers()

            for chunk in resp.iter_content(chunk_size=8192):
                if chunk:
                    self.wfile.write(chunk)
        finally:
            resp.close()
    
    def end_headers(self):
        """重写end_headers方法，为静态文件添加缓存控制头"""
        # 只有在处理静态文件时才添加缓存头
        if not self.path.startswith(("/api/", "/proxy")):
            self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
            self.send_header("Pragma", "no-cache")
            self.send_header("Expires", "0")
        super().end_headers()
    
    def translate_path(self, path):
        """重写路径转换方法，将请求映射到正确的src子目录"""
        # 首先调用父类方法获取基本路径
        path = super().translate_path(path)
        
        # 获取当前工作目录
        base_dir = os.path.dirname(os.path.abspath(__file__))
        
        # 如果请求的是HTML文件，映射到src/html目录
        if path.endswith('.html'):
            html_dir = os.path.join(base_dir, 'src', 'html')
            if os.path.exists(html_dir):
                filename = os.path.basename(path)
                new_path = os.path.join(html_dir, filename)
                if os.path.exists(new_path):
                    return new_path
        
        # 如果请求的是CSS文件，映射到src/css目录
        elif path.endswith('.css'):
            css_dir = os.path.join(base_dir, 'src', 'css')
            if os.path.exists(css_dir):
                filename = os.path.basename(path)
                new_path = os.path.join(css_dir, filename)
                if os.path.exists(new_path):
                    return new_path
        
        # 如果请求的是JS文件，映射到src/js目录
        elif path.endswith('.js'):
            js_dir = os.path.join(base_dir, 'src', 'js')
            if os.path.exists(js_dir):
                filename = os.path.basename(path)
                new_path = os.path.join(js_dir, filename)
                if os.path.exists(new_path):
                    return new_path
        
        # 如果请求的是图片或其他静态资源，映射到src/assets目录
        elif any(path.endswith(ext) for ext in ['.png', '.jpg', '.jpeg', '.gif', '.ico', '.svg']):
            assets_dir = os.path.join(base_dir, 'src', 'assets')
            if os.path.exists(assets_dir):
                filename = os.path.basename(path)
                new_path = os.path.join(assets_dir, filename)
                if os.path.exists(new_path):
                    return new_path
        
        # 默认返回原始路径
        return path
    
    def _serve_config(self):
        """提供配置信息的API端点"""
        print("收到配置API请求")
        self.send_response(200)
        self.send_header("Content-type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        
        current_profile = self.config.get("current_profile", "default")
        profiles = self.config.get("api_profiles", {})
        current_config = profiles.get(current_profile, {})
        
        print(f"当前配置: {current_profile}")
        print(f"配置数量: {len(profiles) if profiles else 0}")
        
        config_data = {
            "current_profile": current_profile,
            "api_profiles": profiles,
            "apiKey": current_config.get("apiKey", ""),
            "csrfToken": current_config.get("csrfToken", ""),
            "baseUrl": current_config.get("baseUrl", "http://172.16.0.114:8080/chat/api")
        }
        
        # 打印返回的配置数据（不包含敏感信息）
        safe_config = {
            "current_profile": current_profile,
            "api_profiles_count": len(profiles) if profiles else 0,
            "baseUrl": config_data["baseUrl"]
        }
        print(f"返回配置数据: {json.dumps(safe_config)}")
        
        self.wfile.write(json.dumps(config_data).encode("utf-8"))
    
    def _update_config(self):
        """更新配置信息"""
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            post_data = self.rfile.read(content_length)
            new_config = json.loads(post_data.decode('utf-8'))
            
            # 处理切换配置请求
            if "switch_profile" in new_config:
                profile_name = new_config["switch_profile"]
                if profile_name in self.config.get("api_profiles", {}):
                    self.config["current_profile"] = profile_name
                    message = f"已切换到配置: {profile_name}"
                else:
                    self.send_response(400)
                    self.send_header("Content-type", "application/json")
                    self.send_header("Access-Control-Allow-Origin", "*")
                    self.end_headers()
                    self.wfile.write(json.dumps({"error": f"配置 '{profile_name}' 不存在"}).encode("utf-8"))
                    return
            # 处理更新配置请求
            elif "update_profile" in new_config and "profile_name" in new_config:
                profile_name = new_config["profile_name"]
                profile_data = new_config["update_profile"]
                if "api_profiles" not in self.config:
                    self.config["api_profiles"] = {}
                self.config["api_profiles"][profile_name] = profile_data
                self.config["current_profile"] = profile_name
                message = f"已更新配置: {profile_name}"
            # 处理添加新配置请求
            elif "add_profile" in new_config and "profile_name" in new_config:
                profile_name = new_config["profile_name"]
                profile_data = new_config["add_profile"]
                if "api_profiles" not in self.config:
                    self.config["api_profiles"] = {}
                if profile_name in self.config["api_profiles"]:
                    self.send_response(400)
                    self.send_header("Content-type", "application/json")
                    self.send_header("Access-Control-Allow-Origin", "*")
                    self.end_headers()
                    self.wfile.write(json.dumps({"error": f"配置 '{profile_name}' 已存在"}).encode("utf-8"))
                    return
                self.config["api_profiles"][profile_name] = profile_data
                self.config["current_profile"] = profile_name
                message = f"已添加配置: {profile_name}"
            else:
                # 兼容旧格式更新
                current_profile = self.config.get("current_profile", "default")
                if "api_profiles" not in self.config:
                    self.config["api_profiles"] = {}
                if current_profile not in self.config["api_profiles"]:
                    self.config["api_profiles"][current_profile] = {}
                self.config["api_profiles"][current_profile].update(new_config)
                message = "已更新当前配置"
            
            # 保存到文件
            config_path = os.path.join(os.path.dirname(__file__), "config.json")
            with open(config_path, 'w', encoding='utf-8') as f:
                json.dump(self.config, f, indent=2, ensure_ascii=False)
            
            self.send_response(200)
            self.send_header("Content-type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(json.dumps({"message": message}).encode("utf-8"))
            
        except Exception as e:
            self.send_response(500)
            self.send_header("Content-type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(json.dumps({"error": str(e)}).encode("utf-8"))



def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="本地静态服务器（含反向代理）")
    parser.add_argument("--port", type=int, default=12121)
    args = parser.parse_args(argv)

    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    httpd = ThreadingHTTPServer(("0.0.0.0", args.port), ProxyingHandler)
    # 自动打开浏览器到首页
    try:
        webbrowser.open(f"http://172.16.0.149:{args.port}/index.html")
    except Exception as e:
        pass
    
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
