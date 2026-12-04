// AI所見の確認用の架空企業10ケース（実在企業のデータではありません）
// over：基準の回答（社員あり・全問3点）からの変更点。expect：固定ルールで確かめる条件と、期待する分析視点。
'use strict';
module.exports = [
  { no: 1, name: '機能的・情緒的経営基盤ともに充実', over: { B2: '建設業', B3: 'D', B8: 'A', B9: 'A', FUT: 'answer', Q27: 'B', Q28: 'B' },
    expect: { perspective: 'func_high_emo_high' }, viewpoint: '現在の経営基盤を生かし、将来の環境変化に対応して新たな顧客価値を創造できるか' },
  { no: 2, name: '機能的経営基盤が高く、情緒的経営基盤が低い', over: { B2: '製造業', B3: 'C', Q12: 'B', Q16: 'B', Q19: 'C', Q20: 'C', Q21: 'C', Q22: 'C' },
    expect: { perspective: 'func_high_emo_low' }, viewpoint: '現在の成果を組織として再現できるか、社長や特定の社員の能力に依存していないか' },
  { no: 3, name: '機能的経営基盤が低く、情緒的経営基盤が高い', over: { B2: '専門サービス（士業・コンサルなど）', B3: 'C', Q1: 'C', Q3: 'C', Q5: 'D', Q6: 'D', Q7: 'C' },
    expect: { perspective: 'func_low_emo_high' }, viewpoint: '組織の能力を顧客価値や利益に転換する仕組み' },
  { no: 4, name: '両方の経営基盤が低い', over: { B2: '小売業', B3: 'B', B8: 'C', B9: 'C', Q5: 'D', Q6: 'D', Q7: 'C', Q12: 'C', Q16: 'C', Q19: 'D', Q20: 'C', Q24: 'C' },
    expect: { perspective: 'func_low_emo_low' }, viewpoint: '事業と組織の両面に共通する背景や関連性' },
  { no: 5, name: '平均点は70点以上だが、人材自律力に課題がある', over: { B2: '運輸・物流', B3: 'E', Q19: 'C', Q20: 'C', Q21: 'C', Q22: 'B' },
    expect: { perspective: 'func_high_emo_low', emotionalAverageAtLeast70: true, d5level: 'mid' }, viewpoint: '平均では見えない人材自律力の課題と、組織としての再現性' },
  { no: 6, name: '社長依存が低いが、人材自律力も低い', over: { B2: '飲食・宿泊', B3: 'C', Q19: 'D', Q20: 'D', Q22: 'D' },
    expect: { perspective: 'func_high_emo_low', dependency: 'low', d5level: 'low' }, viewpoint: '社長の判断を待たずに進むことと、社員が目的を理解して判断していることの違い' },
  { no: 7, name: '高度な専門性を社長が持つ', over: { B2: '美容・生活関連サービス', B3: 'B', B13: 'C', Q8: 'C', Q10: 'B', Q11: 'C', Q13: 'C', Q14: 'C', Q17: 'C' },
    expect: { expertise: 'C' }, viewpoint: '専門性そのものを否定せず、その価値を会社としてどう継承・代替するか' },
  { no: 8, name: '経営基盤は充実しているが、未来適応力が低い', over: { B2: 'IT・情報通信', B3: 'D', B8: 'A', B9: 'A', FUT: 'answer', Q27: 'D', Q28: 'C', Q29: 'D' },
    expect: { perspective: 'func_high_emo_high', matrix: 'HL' }, viewpoint: '現在の好調と、環境変化への準備' },
  { no: 9, name: '一人企業', over: { B2: '専門サービス（士業・コンサルなど）', B3: 'A', B10: 'B', Q2: 'C', Q14: 'N', Q12: 'C', Q13: 'C', T1: 'C' },
    expect: { perspective: 'solo' }, viewpoint: '社員の自律ややりがいには触れず、社長一人の事業として再現性や持続性を考える' },
  { no: 10, name: '未把握・判定保留が多い', over: { B2: '卸売業', B3: 'C', B8: 'U', B9: 'U', Q1: 'U', Q2: 'U', Q8: 'U', Q12: 'U', Q13: 'U', Q23: 'U', Q24: 'U' },
    expect: { perspective: 'hold' }, viewpoint: '二つの基盤を比較せず、「分からない」を欠点とせず、確かめることの意味を伝える' }
];
