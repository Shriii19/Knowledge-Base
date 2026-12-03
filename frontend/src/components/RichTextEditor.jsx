import { useEffect } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';

export default function RichTextEditor({ value, onChange, label }) {
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: false, underline: false })],
    content: value,
    editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': label } },
    onUpdate: ({ editor: current }) => onChange?.(current.getJSON())
  });
  useEffect(() => {
    if (editor && JSON.stringify(editor.getJSON()) !== JSON.stringify(value)) editor.commands.setContent(value, { emitUpdate: false });
  }, [editor, value]);
  if (!editor) return null;
  return <div className="rich-wrapper">
    <span className="text-sm font-semibold text-slate-700">{label}</span><div className="my-2 flex flex-wrap gap-2">
      {[['Bold', () => editor.chain().focus().toggleBold().run()], ['Italic', () => editor.chain().focus().toggleItalic().run()], ['Heading', () => editor.chain().focus().toggleHeading({ level: 2 }).run()], ['Bullets', () => editor.chain().focus().toggleBulletList().run()], ['Numbered list', () => editor.chain().focus().toggleOrderedList().run()], ['Code', () => editor.chain().focus().toggleCodeBlock().run()]].map(([name, action]) => <button key={name} type="button" className="rounded border border-slate-300 px-2 py-1 text-xs" onClick={action}>{name}</button>)}
    </div>
    <EditorContent editor={editor} className="rich-content rich-edit" />
  </div>;
}
