import { campaignSchema } from '../../app/lib/collaborations/security';

export const draft = campaignSchema.parse({
  slug: 'nebelkind',
  version: 0,
  state: 'draft',
  approvalNote: '',
  content: {
    brand: 'Nebelkind',
    title: 'Nebelkind Testkampagne auf UGC VZ',
    summary: 'Nebelkind startet als erste Testkampagne auf UGC VZ, und du kannst dabei sein. Du suchst dir im Nebelkind-Shop eine Cap aus, bekommst sie kostenlos zugeschickt und machst daraus Content. Wie du das umsetzt, entscheidest du.',
    benefit: 'Bei der Umsetzung bist du frei. Zeig die Cap so, wie sie zu dir und deinem Content passt.',
    task: [
      '1. Du suchst dir im Nebelkind-Shop die Cap aus, die zu dir passt.',
      '2. Die Cap wird dir kostenlos zugeschickt.',
      '3. Du erstellst mit der Cap deinen Content.',
    ].join('\n'),
    requirements: 'Vergütet werden nur echte Klicks. Sie müssen nachweisbar und als echt erkennbar sein. Gekaufte oder künstlich erzeugte Klicks zählen nicht.',
    reward: '2 € pro 1.000 Klicks, maximal 500 € pro Creator',
    terms: [
      'Für je 1.000 Klicks auf deinen Beitrag bekommst du 2 €. Maximal gibt es 500 € pro Creator. Das entspricht 250.000 gezählten Klicks.',
      'Die Kampagne läuft bis zum 20.01.2027. Klicks zählen bis einschließlich 20.01.2027.',
    ].join('\n\n'),
    guideUrl: 'https://www.nebelkind.com/THE-CAPS',
    contactName: 'UGC VZ Team',
    contactEmail: 'hi@ugc-vz.de',
  },
});
