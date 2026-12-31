// 代码编辑器：用 CodeMirror 编辑 Main.tsx / voice.json
import React, {useEffect, useRef} from 'react';
import {EditorView, basicSetup} from 'codemirror';
import {EditorState} from '@codemirror/state';
import {javascript} from '@codemirror/lang-javascript';
import {json} from '@codemirror/lang-json';
import {oneDark} from '@codemirror/theme-one-dark';

interface CodeEditorProps {
	value: string;
	language: 'tsx' | 'json';
	onChange: (value: string) => void;
}

export const CodeEditor: React.FC<CodeEditorProps> = ({value, language, onChange}) => {
	const containerRef = useRef<HTMLDivElement>(null);
	const viewRef = useRef<EditorView | null>(null);
	const onChangeRef = useRef(onChange);
	onChangeRef.current = onChange;
	// 程序同步文档（切换文件 / 加载内容）时不要误触发 onChange，否则会把标签标成「有改动」
	const syncingRef = useRef(false);

	useEffect(() => {
		if (!containerRef.current) return;
		const ext = language === 'json' ? json() : javascript({jsx: true, typescript: true});

		const updateListener = EditorView.updateListener.of((update) => {
			if (update.docChanged && !syncingRef.current) {
				onChangeRef.current(update.state.doc.toString());
			}
		});

		const state = EditorState.create({
			doc: value,
			extensions: [basicSetup, ext, oneDark, updateListener, EditorView.lineWrapping],
		});

		const view = new EditorView({state, parent: containerRef.current});
		viewRef.current = view;

		return () => {
			view.destroy();
			viewRef.current = null;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [language]);

	// 外部 value 变化时同步（比如切换文件）
	useEffect(() => {
		const view = viewRef.current;
		if (!view) return;
		const current = view.state.doc.toString();
		if (current !== value) {
			syncingRef.current = true;
			try {
				view.dispatch({changes: {from: 0, to: current.length, insert: value}});
			} finally {
				syncingRef.current = false;
			}
		}
	}, [value]);

	return <div ref={containerRef} style={{width: '100%', height: '100%', fontSize: 13}} />;
};
