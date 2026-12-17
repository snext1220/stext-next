import { ImagePreview } from '@stext/ui';
import { PLAYGROUND_URL } from '../config.js';
import { MANUALS, POST_THREAD } from '../links.js';
import { href } from '../router.js';
import { DocPage, DocSection, type DocChapter } from './Doc.js';

const CHAPTERS = {
  create: { id: 'create', title: 'シナリオを作る' },
  submit: { id: 'submit', title: '投稿の手順' },
  // folder: { id: 'folder', title: 'zip の中身' },
} satisfies Record<string, DocChapter>;

/*
const FOLDER = `stext/ ……………………… シナリオのフォルダー
├─ scenario.json ……… シナリオ本体（Playground で保存したファイル）
├─ capture/ …………… 挿絵
│   ├─ intro.png …… 書庫で紹介する画像（120×180px）
│   └─ xxxxx.png …… 本文の画像（100KB 目安）
├─ bgm/ ………………… 独自の BGM（xxxxx.mp3、1MB 目安）
│   └─ se/ ………………… 独自の効果音（xxxxx.mp3、30KB 目安）
└─ chara/ ……………… 独自のキャラクター画像（100×100px。使うときだけ）`;
*/

/** 投稿：シナリオの作り方と投稿の手順（旧サイトの作品投稿） */
export function Post({ section }: { section?: string }) {
  return (
    <DocPage
      page="post"
      section={section}
      eyebrow="Post"
      title="制作工房（シナリオを投稿する）"
      lede="ソーサリアン NText は、プレイヤーの皆さん一人ひとりが物語を紡ぎ、世界を創るプラットフォームです。新しいシナリオを、いつでも、いつまでも（！）募集しています。"
    >
      <DocSection page="post" chapter={CHAPTERS.create} eyebrow="Create" seed={53}>
        <p>
          皆に遊んでもらえるシナリオを手軽に形にしたい――と常々思っている方は、まずは NText
          で挑戦してみてはいかがでしょう。シナリオを書くための道具、資料、音楽素材などをそろえてお待ちしています。
        </p>
        <h3>Playground で書く</h3>
        <ImagePreview
          className="doc-float"
          triggerClassName="doc-float"
          src={`${import.meta.env.BASE_URL}manual/image/playground-04-branching-current.png`}
          alt="Playgroundの画面。左側に分岐したフロー図、右側に選択肢の編集欄が表示されている"
          width={1600}
          height={1000}
        />
        <p>
          Playground は、ブラウザーで動くシナリオの編集環境です。
          <mark className="doc-marker">インストールは要りません。</mark>
          <mark className="doc-marker">
            シーンをフロー図の上でつなぎ、つなぎ替えながら組み立てられます。
          </mark>
          フラグやアイテム、敵などは「定義」のタブで編集できます。書いたシナリオは、「試遊」のタブでその場で遊べます。
        </p>
        <p>
          テンプレートや公開中のシナリオを開いて、書き方を真似するところから始めるのもお勧めです。各欄の「？」から、書き方の説明（ヘルプ）を読めます。
        </p>
        <div className="end-actions post-playground-actions">
          <a className="btn" href={PLAYGROUND_URL} target="_blank" rel="noopener noreferrer">
            Playgroundを開く
          </a>
          <a
            className="btn ghost"
            href={MANUALS.playground}
            target="_blank"
            rel="noopener noreferrer"
          >
            開発ツールの入門を見る
          </a>
          <a className="btn ghost" href={href({ name: 'recruit' })}>
            募集中の企画を見る
          </a>
          <a className="btn ghost" href={href({ name: 'materials' })}>
            素材と資料を見る
          </a>
        </div>
        <h3>大きなシナリオ（分冊）</h3>
        <p>
          Playgroundでは、目安として約1,000シーンまでの編集をお勧めします（2,000シーンでも編集できることは確認していますが、条件によっては動作がモッサリするかもしれません）。動作が遅いなと感じたら、「
          <a href={href({ name: 'merge' })}>分冊シナリオ分割・統合所</a>
          」で作品を分割して編集することも可能です。完成した分冊のZIPは、同じページで一つのZIPに統合してから投稿します。
        </p>
      </DocSection>

      <DocSection page="post" chapter={CHAPTERS.submit} eyebrow="Submit" seed={59}>
        <ImagePreview
          className="doc-float"
          triggerClassName="doc-float"
          src={`${import.meta.env.BASE_URL}manual/image/playground-12-submit-current.png`}
          alt="作品名、シナリオID、ZIP作成、提出情報の入力欄が並ぶ提出画面"
          width={1600}
          height={1000}
        />
        <ol className="doc-steps">
          <li>
            Playground
            でシナリオを書き、「試遊」で最後まで遊べるか確かめます。「検査」のタブに出た問題も直しておきましょう。
          </li>
          <li>
            Playground の「提出…」から提出用 ZIP
            を作成し、表示される手順に沿ってアップロードと投稿情報の入力を行います。ZIP 内の
            <code>scenario.json</code> がシナリオ本体です。
          </li>
          <li>
            オレンジフォームの別タブで内容を確認して最終送信すると、確認メールが送られます。フォームが利用できない場合は、下の
            GitHub Discussions を代替の提出先として利用してください。.zip
            は投稿に添付できます（GitHub のアカウントが必要です）。
          </li>
          <li>管理者が確認したあと、書庫に公開されます。公開まで、しばらくお待ちください。</li>
        </ol>
        <div className="end-actions">
          <a className="btn" href={POST_THREAD} target="_blank" rel="noopener noreferrer">
            GitHub から投稿する（要ログイン）
          </a>
        </div>
        <p className="doc-small">
          ※
          ギガファイル便の保持期間は7日以上を選んでください。連絡先やダウンロードキーを公開の投稿欄に書かないでください。
        </p>
      </DocSection>

      {/*
      <DocSection page="post" chapter={CHAPTERS.folder} eyebrow="Folder" seed={61}>
        <p>.zip は、次のフォルダー構成で作ってください。使わないフォルダーは要りません。</p>
        <pre className="doc-tree" aria-label="zip のフォルダー構成">
          {FOLDER}
        </pre>
        <ul>
          <li>
            SText の標準の BGM（<code>@field05</code>{' '}
            のように指定する曲）と効果音は、同梱しなくてかまいません。
          </li>
          <li>
            <code>intro.png</code> は、書庫の一覧と詳細に表示する、シナリオの顔となる画像です。
          </li>
          <li>
            <code>chara/</code> は、キャラクターの画像をシナリオ独自のものにするときだけ使います（「
            <a href={href({ name: 'materials' })}>キャラ画像素材集</a>
            」を参照）。
          </li>
        </ul>
      </DocSection>
      */}
    </DocPage>
  );
}
