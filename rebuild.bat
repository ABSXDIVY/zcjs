@echo off
echo 正在重新打包项目...
pyinstaller start_server.spec --clean
echo.
echo 打包完成！可执行文件位于 dist\start_server.exe
echo.
echo 启动服务器命令：
echo cd dist
echo start_server.exe
pause