// preload：向渲染进程暴露安全的桥接 API
const {contextBridge, ipcRenderer} = require('electron');

contextBridge.exposeInMainWorld('mandong', {
	getServerInfo: () => ipcRenderer.invoke('server-info'),
	pickFiles: (category) => ipcRenderer.invoke('pick-files', {category}),
	saveVideoAs: (srcPath) => ipcRenderer.invoke('save-video-as', {srcPath}),
	openPath: (p) => ipcRenderer.invoke('open-path', p),
});
