declare module 'virtual:tokens.css' {}
declare module '*.css' {}
declare module '*?raw' { const text: string; export default text; }
declare module '*?url' { const url: string; export default url; }
