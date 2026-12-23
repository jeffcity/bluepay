// Adapted from SnowAdmin layout-defaults, drawer-aside and useDevicesSize (MIT).
import { createApp, h, computed, ref, watch, onMounted } from 'vue';
import { useWindowSize } from '@vueuse/core';
import Layout from '@arco-design/web-vue/es/layout';
import Drawer from '@arco-design/web-vue/es/drawer';
import '@arco-design/web-vue/es/layout/style/css.js';
import '@arco-design/web-vue/es/drawer/style/css.js';

type Page = { id:string; title:string; icon:string; mobile:string };
declare global {
  interface Window {
    __BP_PAGE_ID__: string;
    mrqH5: {
      items: Page[];
      accountLinks: {title:string}[];
      go(id:string,action?:string):void;
      tabs(visible:boolean):void;
      icon(id:string):string;
    };
  }
}
const portal = window.mrqH5;
const pages = portal.items;
const active = window.__BP_PAGE_ID__;
const showNavigation = ref(true);
const drawer = ref(false);
const current = pages.find(item=>item.id===active)!;
const host = document.createElement('div');
host.id='snow-merchant';
const content = [...document.querySelectorAll('body > .page-head,body > .page-shell,body > main')];
document.body.prepend(host);

function useDevicesSize() {
  const { width } = useWindowSize();
  const isPc = computed(() => width.value > 1024);
  const isPad = computed(() => width.value > 768 && width.value <= 1024);
  const isMobile = computed(() => width.value <= 768);
  return { isPc, isPad, isMobile };
}

portal.tabs = (visible:boolean) => {
  showNavigation.value = visible;
  document.body.classList.toggle('mrq-no-tabs', !visible);
  if (!visible) drawer.value = false;
};

const shell = createApp({
  setup() {
    const { isPc, isPad, isMobile } = useDevicesSize();
    const section = ref<HTMLElement>();
    const menuButton = ref<HTMLButtonElement>();
    watch(isPc,()=>drawer.value=false);
    onMounted(()=>{
      // Mount once. Reflow never recreates the business document or its active form.
      section.value!.append(...content);
    });

    function open(item:Page,action='') {
      drawer.value=false;
      if (item.id===active && !action) window.scrollTo(0,0);
      else portal.go(item.id,action);
    }
    const symbol = (id:string)=>h('span',{class:'sn-symbol',innerHTML:portal.icon(id)});
    const itemButton = (item:Page)=>h('button',{
      key:item.id,type:'button','data-shield-me':item.id==='beauty-h5-me'?'':undefined,'aria-current':active===item.id?'page':undefined,
      onClick:()=>open(item)
    },[symbol(item.icon),item.title]);
    const menu = ()=>h('nav',{class:'sn-list','aria-label':'全部商户功能'},[
      ...pages.map(itemButton),
      h('h3','账户服务'),
      ...portal.accountLinks.map((link,i)=>h('button',{
        key:link.title,type:'button',onClick:()=>open(pages.find(item=>item.id==='beauty-h5-me')!,link.title)
      },[symbol(['lock','link','clipboard'][i]),link.title]))
    ]);
    return ()=> h(Layout,{
      class:['sn-layout',{'sn-pc':isPc.value,'sn-pad':isPad.value,'sn-mobile':isMobile.value}],
      hasSider:isPc.value && showNavigation.value
    },()=>[
      isPc.value && showNavigation.value && h('aside',{class:'sn-aside'},[h('h2','美人桥'),menu()]),
      h('div',{class:'sn-business',ref:section,key:'business'}),
      !isPc.value && showNavigation.value && h('nav',{class:'mrq-tabs','aria-label':'商户端导航'},pages.map(itemButton)),
      !isPc.value && showNavigation.value && current.mobile==='wallet' && h('button',{
        class:'sn-menu-button',ref:menuButton,type:'button','aria-label':'打开商户导航','aria-expanded':drawer.value,
        onClick:()=>drawer.value=true
      },[h('svg',{viewBox:'0 0 24 24',width:24,height:24,fill:'none',stroke:'currentColor','stroke-width':1.9,'stroke-linecap':'round','aria-hidden':'true'},[h('path',{d:'M3 5h18M3 12h18M3 19h13'})])]),
      !isPc.value && h(Drawer,{
        title:'美人桥商户端',placement:'left',width:'min(82vw,320px)',visible:drawer.value,
        footer:false,unmountOnClose:true,maskClosable:true,escToClose:true,
        onCancel:()=>drawer.value=false,onClose:()=>menuButton.value?.focus({preventScroll:true})
      },{default:menu})
    ]);
  }
});
shell.mount(host);
window.addEventListener('pagehide',event=>{if(!event.persisted) shell.unmount()},{once:true});
