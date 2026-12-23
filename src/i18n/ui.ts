import { withBase } from '../lib/url';

export const langs = ['zh', 'en'] as const;
export type Lang = (typeof langs)[number];
export const defaultLang: Lang = 'zh';

export const htmlLang: Record<Lang, string> = { zh: 'zh-CN', en: 'en' };
export const ogLocale: Record<Lang, string> = { zh: 'zh_CN', en: 'en_US' };

export const ui = {
  zh: {
    'skip': '跳到正文',
    'nav.label': '主导航',
    'nav.home': '首页',
    'nav.blog': '文章',
    'nav.links': '找到我',
    'lang.label': '语言',
    'theme.label': '主题',
    'rss.label': '订阅 RSS',
    'theme.system': '跟随系统',
    'theme.light': '浅色',
    'theme.dark': '深色',
    'home.writing': '最近的文章',
    'home.allPosts': '全部文章',
    'home.projects': '最近的项目',
    'home.allProjects': '全部项目',
    'home.links': '找到我',
    'links.copy': '点击复制',
    'links.copied': '已复制',
    'home.empty': '还没有文章。',
    'avatar.label': '像素头像，在几种字符与像素风格之间自动轮换，指针移上去可看原图配色',
    'avatar.styles': '切换风格',
    'avatar.ascii': '字符',
    'avatar.dither': '抖动',
    'avatar.pixel': '像素',
    'avatar.dots': '网点',
    'avatar.cross': '十字',
    'avatar.braille': '点字',
    'avatar.hatch': '刻线',
    'blog.title': '文章',
    'blog.description': '写下来的东西。',
    'blog.count': '篇',
    'blog.countOne': '篇',
    'blog.otherLang': 'EN',
    'post.back': '全部文章',
    'badge.both': '中英双语',
    'badge.zh': '仅中文',
    'badge.en': '仅英文',
    'post.minutes': '分钟',
    'post.updated': '更新于',
    'post.prev': '上一篇',
    'post.next': '下一篇',
    'post.comments': '评论',
    'post.commentsNote': '在GitHub上留言，审核通过后会显示在这里。',
    'post.commentsEmpty': '还没有留言。',
    'post.commentsWrite': '在GitHub上留言',
    'post.commentsOwner': '博主',
    'outline.label': '本页目录',
    'outline.intro': '开头',
    'dock.menu': '菜单',
    'dock.close': '关闭',
    'post.licenseBefore': '除特别声明外，本站文章均采用',
    'post.licenseAfter': '许可协议，转载请注明出处。',
    'post.licenseHref': 'https://creativecommons.org/licenses/by-nc-nd/4.0/legalcode.zh-hans',
    'end.title': '读完了，聊两句？',
    'end.body': '有想法、问题或者纠错，都欢迎留言，也可以通过下面的方式找到我。',
    'end.comment': '留言',
    'end.email': '邮箱',
    'post.rss': '订阅本文的 RSS',
    'post.home': '首页',
    'footer.site': '站点',
    'footer.friends': '友情链接',
    'notFound.title': '这里什么都没有',
    'notFound.body': '页面可能被移动或删除了。',
    'notFound.home': '回到首页',
  },
  en: {
    'skip': 'Skip to content',
    'nav.label': 'Main',
    'nav.home': 'Home',
    'nav.blog': 'Writing',
    'nav.links': 'Find me',
    'lang.label': 'Language',
    'theme.label': 'Theme',
    'rss.label': 'RSS feed',
    'theme.system': 'System',
    'theme.light': 'Light',
    'theme.dark': 'Dark',
    'home.writing': 'Recent writing',
    'home.allPosts': 'All posts',
    'home.projects': 'Recent projects',
    'home.allProjects': 'All projects',
    'home.links': 'Find me',
    'links.copy': 'Click to copy',
    'links.copied': 'Copied',
    'home.empty': 'Nothing here yet.',
    'avatar.label': 'Pixel avatar cycling through text and pixel styles; point at it to see its original colours',
    'avatar.styles': 'Change style',
    'avatar.ascii': 'ASCII',
    'avatar.dither': 'Dither',
    'avatar.pixel': 'Pixel',
    'avatar.dots': 'Dots',
    'avatar.cross': 'Cross',
    'avatar.braille': 'Braille',
    'avatar.hatch': 'Hatch',
    'blog.title': 'Writing',
    'blog.description': 'Things written down.',
    'blog.count': 'posts',
    'blog.countOne': 'post',
    'blog.otherLang': '中文',
    'post.back': 'All posts',
    'badge.both': 'In Chinese and English',
    'badge.zh': 'Chinese only',
    'badge.en': 'English only',
    'post.minutes': 'min read',
    'post.updated': 'Updated',
    'post.prev': 'Previous',
    'post.next': 'Next',
    'post.comments': 'Comments',
    'post.commentsNote': 'Comment on GitHub; comments appear here once approved.',
    'post.commentsEmpty': 'No comments yet.',
    'post.commentsWrite': 'Comment on GitHub',
    'post.commentsOwner': 'Author',
    'outline.label': 'On this page',
    'outline.intro': 'Intro',
    'dock.menu': 'Menu',
    'dock.close': 'Close',
    'post.licenseBefore': 'Unless otherwise stated, posts on this site are licensed under ',
    'post.licenseAfter': '. Please credit the source when sharing.',
    'post.licenseHref': 'https://creativecommons.org/licenses/by-nc-nd/4.0/legalcode.en',
    'end.title': 'Thoughts?',
    'end.body': 'Questions, ideas or corrections are welcome in the comments, or reach me another way below.',
    'end.comment': 'Comment',
    'end.email': 'Email',
    'post.rss': 'RSS feed for this post',
    'post.home': 'Home',
    'footer.site': 'Site',
    'footer.friends': 'Friends',
    'notFound.title': 'Nothing here',
    'notFound.body': 'The page may have moved or been removed.',
    'notFound.home': 'Back home',
  },
} as const;

/** One entry in a page outline (table of contents). */
export interface OutlineItem {
  id: string;
  text: string;
  depth: number;
}

export type UIKey = keyof (typeof ui)['zh'];

export function useTranslations(lang: Lang) {
  return (key: UIKey): string => ui[lang][key] ?? ui[defaultLang][key];
}

/**
 * The space between a number or Latin word and the text beside it. Chinese
 * leaves that gap to `text-autospace`, so it is empty there.
 */
export function wordGap(lang: Lang): string {
  return lang === 'zh' ? '' : ' ';
}

export function otherLang(lang: Lang): Lang {
  return lang === 'zh' ? 'en' : 'zh';
}

/** Path for a locale without the base prefix, e.g. ("en", "/blog/") -> "/en/blog/". */
export function localeRoute(lang: Lang, path = '/'): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return lang === defaultLang ? clean : `/${lang}${clean}`;
}

/** Same as localeRoute, with the base prefix applied. */
export function localePath(lang: Lang, path = '/'): string {
  return withBase(localeRoute(lang, path));
}
