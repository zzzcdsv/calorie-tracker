// 界面文字集中放在这里，以后加英文只需补一份 en。
window.I18N = {
  zh: {
    appName: '热量记录',
    tabToday: '今天', tabWeight: '体重', tabFoods: '食物库', tabMe: '我的',
    today: '今天', yesterday: '昨天', tomorrow: '明天',
    remaining: '剩余', over: '超出', kcal: '千卡',
    budget: '预算', eaten: '已吃', exercise: '运动', remainingEq: '剩余',
    protein: '蛋白质', carbs: '碳水', fat: '脂肪', fiber: '纤维', sugar: '糖', satfat: '饱和脂肪', salt: '盐', energy: '热量',
    meals: { breakfast: '早餐', lunch: '午餐', dinner: '晚餐', snack: '加餐' },
    addFood: '添加食物', copyYesterday: '复制昨天的', saveAsMeal: '存为常用餐',
    exerciseTitle: '运动', addExercise: '添加运动', exerciseBackNote: '计入剩余：{p}%',
    search: '搜索食物（中英文都可以）', scan: '扫条码', newFood: '新建食物',
    recent: '最近吃过', savedMeals: '常用餐', myFoods: '我的食物', online: '在线搜索 Open Food Facts',
    onlineHint: '本地没找到？点上面的按钮去在线库搜（英文名更容易搜到）',
    noResult: '没有找到', loading: '正在查询…', netError: '网络出错了，请稍后再试',
    grams: '克数', serving: '份量', addTo: '加到', add: '添加', save: '保存', cancel: '取消', del: '删除', edit: '编辑', done: '完成',
  }
};
window.LANG = 'zh';
window.t = function (k, vars) {
  const parts = k.split('.');
  let v = window.I18N[window.LANG];
  for (const p of parts) v = v && v[p];
  if (v == null) return k;
  if (vars) for (const x in vars) v = v.replace('{' + x + '}', vars[x]);
  return v;
};
