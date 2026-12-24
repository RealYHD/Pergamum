export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    console.log('pergamum extension installed');
  });
});
