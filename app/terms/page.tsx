import Link from "next/link";

export const metadata = {
  title: "用户服务协议｜小宣资料库",
  description: "小宣资料库用户服务协议"
};

const sections = [
  {
    title: "一、协议的订立与变更",
    content: [
      "欢迎使用小宣资料库。本协议是你与小宣资料库之间关于注册、登录和使用本网站服务所订立的协议。你在登录或注册前主动勾选同意本协议及《隐私政策》，即表示你已阅读、理解并愿意遵守相关内容。",
      "如服务内容或适用规则发生变化，我们可能在页面更新本协议，并通过页面提示等合理方式告知。涉及你重大权益的变化，我们会以更显著的方式提示。更新后的协议会注明生效日期。"
    ]
  },
  {
    title: "二、账号注册与登录",
    content: [
      "你可以使用邮箱验证码或微信登录。新用户首次完成验证后，系统会自动创建账号，无需另外设置密码。请使用你本人有权使用的邮箱和微信账号，并妥善保管验证码及登录状态。",
      "你可以自愿选择是否使用微信昵称和头像。已有邮箱账号绑定微信后，原有会员权益、收藏等账号数据保持不变。请不要出租、出借、转让账号，或允许他人以你的账号从事违规活动。",
      "如发现账号被异常使用，请尽快退出登录并通过站内“提交问题”联系我们。因你主动泄露验证码、共享账号或未及时退出公共设备造成的损失，需要由你承担相应责任。"
    ]
  },
  {
    title: "三、资料内容与使用范围",
    content: [
      "本网站提供党务工作相关的制度文件、流程说明、表格模板、填写提示及整理服务。资料用于日常学习和工作参考；具体工作仍应结合你所在地区、单位的现行制度和上级要求执行。",
      "网站页面、编排及原创内容的知识产权受适用法律保护。资料中引用或整理的公开文件，其权利归属不因收录而改变。未经相应权利人许可，不得批量复制、转售网站内容，不得利用技术手段抓取数据库或绕过访问限制。",
      "你下载资料后，可在权限范围内用于个人学习或所在单位的工作。对涉密、内部或含个人信息的内容，请遵守保密和数据安全要求，不要上传、传播不应公开的材料。"
    ]
  },
  {
    title: "四、会员服务与订单",
    content: [
      "会员套餐、价格、有效期和具体权益以你下单时页面展示及订单信息为准。本网站目前不默认提供自动续费；会员到期后是否继续使用付费服务，由你自行决定。",
      "数字资料和在线会员具有即时交付特点。支付前请确认登录账号、套餐和权益。支付成功后，如发现未到账、重复扣款或无法使用已购服务，请通过站内“提交问题”提供订单信息，我们会核实处理。退款依法依规及订单页面公示规则办理，不作超出实际服务能力的承诺。",
      "请不要伪造支付凭证、恶意套取资料、干扰交易或利用漏洞获取未购买的服务。异常订单经核实后，我们可能暂停交付或采取必要措施。"
    ]
  },
  {
    title: "五、使用规范",
    content: [
      "使用本网站时，不得发布或传播违法、有害、侵权、虚假或干扰他人正常使用的内容；不得攻击网站、扫描漏洞、恶意占用资源、绕过登录和权限控制，或从事其他危害网络安全的行为。",
      "你通过提问等渠道提交内容时，应确保拥有相应权利，并主动删除国家秘密、工作秘密以及不必要的身份证号、联系方式等敏感信息。为处理你的请求，我们会在必要范围内查看你提交的内容。"
    ]
  },
  {
    title: "六、服务调整与责任边界",
    content: [
      "我们会尽力保持服务稳定，但维护升级、网络故障、第三方服务异常或不可抗力可能导致短暂中断。我们会根据实际情况修复并减少影响，不对超出合理控制范围的损失作不实承诺。",
      "资料会按工作情况持续整理，但不能保证所有模板在任何地区、任何场景均直接适用。使用资料前请自行核对最新制度及本单位要求。",
      "对于违反本协议、侵害他人权益或影响服务安全的行为，我们可以视情况限制功能、暂停服务或终止账号，并保留依法追究责任的权利。"
    ]
  },
  {
    title: "七、账号注销与联系我们",
    content: [
      "你可以通过站内“提交问题”申请注销账号或解除微信绑定。我们会在核实账号归属后处理；存在未完成订单、争议或依法需要保留的记录时，会先完成必要处理。",
      "如对本协议、会员订单或账号使用有疑问，请使用网站“提交问题”功能联系我们，并提供必要的订单号或账号信息，以便核实。"
    ]
  }
];

export default function TermsPage() {
  return (
    <article className="mx-auto max-w-4xl px-5 py-12 lg:px-8">
      <Link href="/login" className="text-sm font-medium text-[#9a4650] hover:underline">← 返回登录</Link>
      <header className="mt-6 border-b border-brand-line pb-7">
        <h1 className="text-3xl font-semibold text-brand-ink">小宣资料库用户服务协议</h1>
        <p className="mt-3 text-sm leading-7 text-neutral-500">更新日期：2026 年 12 月 24 日<br />生效日期：2026 年 12 月 24 日</p>
      </header>
      <div className="mt-8 rounded-2xl border border-brand-line bg-white p-6 shadow-soft sm:p-8">
        <p className="rounded-xl bg-brand-gray px-5 py-4 text-base leading-8 text-neutral-700">请重点阅读账号使用、资料版权、会员订单及责任边界等内容。如不同意本协议，请不要勾选同意或继续注册、登录。</p>
        {sections.map((section) => (
          <section key={section.title} className="mt-8">
            <h2 className="text-xl font-semibold text-brand-ink">{section.title}</h2>
            {section.content.map((paragraph) => <p key={paragraph} className="mt-3 text-base leading-8 text-neutral-700">{paragraph}</p>)}
          </section>
        ))}
        <p className="mt-10 border-t border-brand-line pt-6 text-base leading-8 text-neutral-700">个人信息如何收集、使用和保护，请同时阅读 <Link href="/privacy" className="font-medium text-[#9a4650] underline underline-offset-4">《隐私政策》</Link>。</p>
      </div>
    </article>
  );
}
