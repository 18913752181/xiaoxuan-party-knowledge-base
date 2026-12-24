import Link from "next/link";

export const metadata = {
  title: "隐私政策｜小宣资料库",
  description: "小宣资料库个人信息收集、使用、共享、保存与保护规则"
};

const infoRows = [
  ["邮箱登录", "邮箱地址、验证码验证结果、账号标识", "创建和识别账号、发送验证码、保持登录及保障账号安全", "使用邮箱登录所必需"],
  ["微信登录", "微信账号标识（如 openid）、授权状态", "创建或识别账号、绑定已有账号、保持登录", "使用微信登录所必需"],
  ["可选微信资料", "微信昵称、头像链接", "完善首次注册时的账号展示信息", "可拒绝，不影响基本登录"],
  ["账号与使用记录", "昵称和头像设置、会员状态、收藏及下载记录", "提供个人页、收藏、下载和会员权益", "使用相应功能所必需"],
  ["订单与支付", "订单号、购买项目、金额、支付状态、支付交易标识", "完成收款、交付权益、对账、售后及争议处理", "购买付费服务所必需"],
  ["安全与访问记录", "必要的网络信息、登录时间、随机访客标识、访问日期及安全日志", "防止恶意请求、统计匿名访问量、排查故障和保障安全", "保障网站安全与稳定运行"],
  ["问题与反馈", "你提交的问题文字及必要的账号或订单信息", "受理、答复、核实及跟踪问题", "使用问题反馈功能时提供"]
];

const serviceRows = [
  ["数据库与账号数据服务（含 Supabase）", "账号、会员、收藏、下载及必要的业务记录", "存储业务数据并提供登录、权益和记录功能"],
  ["验证码邮件服务", "邮箱地址、验证码发送所需信息", "发送登录验证码"],
  ["微信登录服务", "授权凭证、微信账号标识；另行授权时包括昵称和头像", "完成微信授权、扫码或快捷登录"],
  ["微信支付服务", "订单号、金额、支付状态及交易标识", "完成支付、对账、退款及售后处理"]
];

const sections = [
  {
    title: "一、适用范围与处理原则",
    content: [
      "1.1 本政策适用于你访问、注册、登录和使用小宣资料库时涉及的个人信息处理活动，包括网站提供的资料检索、收藏下载、会员订单、微信登录及问题反馈等服务。",
      "1.2 我们遵循合法、正当、必要、诚信和公开透明原则，只在实现明确、合理功能所必需的范围内处理个人信息，并采取与风险相适应的安全保护措施。",
      "1.3 本政策不适用于第三方独立提供的网站或服务。你跳转至微信等第三方页面时，其信息处理活动由相应第三方依据其隐私规则独立负责。"
    ]
  },
  {
    title: "二、我们收集的个人信息",
    content: [
      "2.1 我们会根据你选择的功能处理下列信息。标注为“可拒绝”的信息不影响基本登录；其他信息如拒绝提供，相应的登录、下载、购买或反馈功能可能无法使用。",
      "2.2 网站不获取或保存你的微信支付密码、银行卡密码，也不会主动收集你的通讯录、相册、精确位置、麦克风或摄像头信息。",
      "2.3 请避免在问题反馈中提交国家秘密、工作秘密、内部敏感资料，以及与问题无关的身份证件、金融账户、健康信息等敏感个人信息。确需处理敏感个人信息时，我们会依法说明必要性及影响，并在需要时取得你的单独同意。"
    ]
  },
  {
    title: "三、我们如何使用个人信息",
    content: [
      "3.1 上述信息仅用于账号注册与登录、内容访问、收藏和下载、会员权益及订单交付、问题答复、安全审计、故障排查和服务改进。",
      "3.2 我们不会把微信登录视为你同意接收营销信息，不会出售你的个人信息，也不会利用必要登录信息进行跨网站广告跟踪。",
      "3.3 如需将信息用于本政策未说明的新用途，或处理目的、方式发生变化，我们会依法重新告知，并在需要时取得你的同意。"
    ]
  },
  {
    title: "四、Cookie 与浏览器存储",
    content: [
      "4.1 我们使用必要的 Cookie 保存登录会话、微信授权状态和短期扫码凭证，也会使用浏览器存储保存必要的页面设置及随机访客标识。它们用于保障登录、统计匿名访问量和网站正常运行。",
      "4.2 你可以通过浏览器清除 Cookie 或本地存储，但这可能导致退出登录、页面设置重置，尚未完成的扫码登录也可能失效。请勿在公共设备上保留登录状态。"
    ]
  },
  {
    title: "五、委托处理、共享与第三方服务",
    content: [
      "5.1 为实现相应功能，我们会使用必要的技术服务商。相关服务商仅在其提供服务的必要范围内处理信息，我们会依法要求其履行保密和安全保护义务。",
      "5.2 除下列情形外，我们不会向其他第三方提供你的个人信息：取得你的单独同意；履行法定义务或配合有权机关依法提出的要求；为保护用户、网站或公众的安全和合法权益所必需；或法律法规允许的其他情形。",
      "5.3 如发生合并、分立、解散、资产或业务转让等导致个人信息转移的情形，我们会依法告知接收方，并要求其继续受本政策约束；处理目的或方式变更时，接收方应依法重新取得你的同意。"
    ]
  },
  {
    title: "六、信息保存与删除",
    content: [
      "6.1 账号资料、会员权益和使用记录通常在账号存续及实现服务目的所需期间保存；登录会话 Cookie 的有效期以页面实际设置为准。",
      "6.2 订单和交易记录按照适用的财务、税务及法律要求保存；登录与安全日志在实现安全目的所需的合理期限内保存。超过必要期限后，我们会依法删除或匿名化处理。",
      "6.3 注销账号后，我们会停止提供基于账号的服务，并删除或匿名化处理相关个人信息，但法律法规要求保留、处理未完成订单或解决争议所必需的信息除外。",
      "6.4 如服务商的存储地点涉及中华人民共和国境外，我们会依法履行告知、单独同意或其他适用程序，并采取必要措施保障个人信息安全。"
    ]
  },
  {
    title: "七、信息安全保护",
    content: [
      "7.1 我们采取访问控制、登录凭证保护、敏感配置隔离、传输加密及必要的安全审计等合理措施，防止个人信息遭到未经授权的访问、篡改、泄露或丢失。",
      "7.2 互联网服务无法保证绝对安全。如发生个人信息安全事件，我们会依法采取补救措施，并按照法律要求向有关部门报告、向你告知事件情况及可采取的防范措施。",
      "7.3 你也应妥善保管验证码和登录状态，不在公共设备上保持登录，不扫描来源不明的登录二维码，不向他人透露配对码。"
    ]
  },
  {
    title: "八、你的权利与账号注销",
    content: [
      "8.1 你可以在“个人页”查看账号状态、调整昵称或头像、管理微信绑定，并通过站内“提交问题”申请查询、复制、更正、补充或删除相关个人信息，或申请注销账号。",
      "8.2 对基于同意开展的个人信息处理，你可以通过取消授权、解绑微信、清除 Cookie 或联系我们等方式撤回同意。撤回不影响撤回前基于同意已开展处理的效力；必要功能信息被撤回后，对应功能可能无法继续使用。",
      "8.3 为保护账号安全，我们可能需要核验账号归属。存在未完成订单、争议或法律规定必须保留的信息时，部分内容会在处理完毕或保存期限届满后再删除。退出登录不等于注销账号。",
      "8.4 如你不同意本政策的更新内容，可以停止使用相关服务并申请注销账号；如认为你的个人信息权益受到侵害，也可以通过下述渠道投诉。"
    ]
  },
  {
    title: "九、未成年人保护",
    content: [
      "9.1 本网站主要面向有工作资料查阅需求的成年用户，不专门面向不满十四周岁的未成年人。未成年人应在监护人陪同和指导下使用，不应自行注册、提交个人信息或购买服务。",
      "9.2 如监护人发现未成年人未经同意向我们提供了个人信息，请通过站内“提交问题”联系我们，我们会在核实后依法处理。"
    ]
  },
  {
    title: "十、政策更新",
    content: [
      "10.1 本政策更新时会在本页公布新的更新和生效日期。若发生个人信息处理目的、方式、信息种类或对外提供规则等重大变化，我们会通过显著提示等合理方式告知，并在需要时重新取得你的同意。",
      "10.2 未经你明确同意，我们不会以政策更新为由削减你依法享有的个人信息权利。"
    ]
  },
  {
    title: "十一、联系我们",
    content: [
      "11.1 如对本政策或个人信息处理有疑问、意见、请求或投诉，请使用网站“提交问题”功能联系我们。请说明账号和具体请求，我们会在核实身份后依法及时处理。",
      "11.2 为保护你的信息安全，请不要在问题描述中提交验证码、支付密码或与请求无关的敏感信息。"
    ]
  }
];

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-4xl px-5 py-12 lg:px-8">
      <Link href="/login" className="text-sm font-medium text-[#9a4650] hover:underline">← 返回登录</Link>
      <header className="mt-6 border-b border-brand-line pb-7">
        <p className="text-sm font-medium tracking-[0.16em] text-[#9a4650]">个人信息保护</p>
        <h1 className="mt-3 text-3xl font-semibold text-brand-ink">小宣资料库隐私政策</h1>
        <p className="mt-3 text-sm leading-7 text-neutral-500">更新日期：2026 年 12 月 24 日<br />生效日期：2026 年 12 月 24 日</p>
      </header>
      <div className="mt-8 rounded-2xl border border-brand-line bg-white p-6 shadow-soft sm:p-9">
        <div className="rounded-xl border border-[#ead5d0] bg-[#fff8f6] px-5 py-4 text-base leading-8 text-neutral-700">
          <strong className="font-semibold text-brand-ink">核心说明：</strong>我们仅处理登录、资料服务、会员订单和安全保障所需的信息。微信昵称和头像只有在你主动选择并授权后才会获取；我们不会出售你的个人信息。
        </div>
        {sections.map((section) => (
          <section key={section.title} className="mt-9 scroll-mt-24">
            <h2 className="border-l-4 border-[#9a4650] pl-3 text-xl font-semibold text-brand-ink">{section.title}</h2>
            {section.title.startsWith("二、") ? (
              <div className="mt-5 overflow-x-auto rounded-xl border border-brand-line">
                <table className="w-full min-w-[720px] border-collapse text-left text-sm leading-6 text-neutral-700">
                  <thead className="bg-brand-gray text-brand-ink"><tr><th className="px-4 py-3 font-semibold">场景</th><th className="px-4 py-3 font-semibold">信息类型</th><th className="px-4 py-3 font-semibold">处理目的</th><th className="px-4 py-3 font-semibold">是否必需</th></tr></thead>
                  <tbody>{infoRows.map((row) => <tr key={row[0]} className="border-t border-brand-line align-top">{row.map((cell, index) => <td key={cell} className={`px-4 py-3 ${index === 0 ? "font-medium text-brand-ink" : ""}`}>{cell}</td>)}</tr>)}</tbody>
                </table>
              </div>
            ) : null}
            {section.title.startsWith("五、") ? (
              <div className="mt-5 overflow-x-auto rounded-xl border border-brand-line">
                <table className="w-full min-w-[680px] border-collapse text-left text-sm leading-6 text-neutral-700">
                  <thead className="bg-brand-gray text-brand-ink"><tr><th className="px-4 py-3 font-semibold">服务类型</th><th className="px-4 py-3 font-semibold">涉及信息</th><th className="px-4 py-3 font-semibold">使用目的</th></tr></thead>
                  <tbody>{serviceRows.map((row) => <tr key={row[0]} className="border-t border-brand-line align-top">{row.map((cell, index) => <td key={cell} className={`px-4 py-3 ${index === 0 ? "font-medium text-brand-ink" : ""}`}>{cell}</td>)}</tr>)}</tbody>
                </table>
              </div>
            ) : null}
            {section.content.map((paragraph) => <p key={paragraph} className="mt-4 text-base leading-8 text-neutral-700">{paragraph}</p>)}
          </section>
        ))}
        <p className="mt-10 border-t border-brand-line pt-6 text-base leading-8 text-neutral-700">使用账号和会员服务的其他规则，请同时阅读 <Link href="/terms" className="font-medium text-[#9a4650] underline underline-offset-4">《小宣资料库用户服务协议》</Link>。</p>
      </div>
    </article>
  );
}
