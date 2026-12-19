# MoriMeta Agent Instructions

## Code implementation principles

Where these principles conflict with existing design or implementation guidance, follow these principles.

- Keep code in one function unless it needs to be composable or reusable.
- Validate unknown values once at the boundary that owns them. Pass typed values inward instead of repeating `typeof value === "object"` and property-existence checks. Do not defensively revalidate values already guaranteed by a schema, constructor, or internal type.
- Do not extract single-use helpers preemptively. Keep logic at the call site unless a helper is reused, hides a genuinely complex boundary, or has a clear independent name that improves the caller.
- Before adding complexity for a speculative or vanishingly unlikely race or security edge case, explain the concrete failure mode, likelihood, and complexity cost to Morii and get buy-in. Do not silently expand scope for theoretical robustness.
- Avoid `try`/`catch` where possible.

# 设计工作约定（design-kit v2）

> Claude Code 和 Codex 共用，`CLAUDE.md` 只导入本文件。
> 这套约定的目标不是「管理设计」，而是让设计**发散、具体、被真正看过、被记住**。
> 细则在 `docs/design-kit/`，需要时再读对应那一份，不要一次全读。

## 一、四条根本原则

1. **发散优先。** 默认做法是同时做出几个真正不同的方向，让人挑，而不是你替人收敛到「最稳妥」的那一个。
2. **具体胜过形容词。** 「克制」「高级」「有质感」不算决定。能写成 hex、字体名、px、ms、栏数的才算。
3. **没看过就不算做完。** 设计必须渲染、截图、亲眼看（读取 PNG），写出具体问题再改。只读代码得出的「看起来不错」无效。
4. **概念先行。** 每个方向先有一句话的世界观（「这是一台暗房里的……」），所有选择都要对它负责。

## 二、优先级

1. 用户当下的明确指令。
2. 项目里已选定的 `DESIGN.md` 与 `docs/design-decisions.md`。
3. `docs/design-kit/` 里的规则与方向库。
4. 任何 Skill 的建议。

设计类 Skill 默认**不主动使用**：它们来自不同作者，叠在一起得到的是更平均的平均值。用户点名了才用；用了也只当参考，以本约定为准。工程类 Skill（调试、验证、代码审查）照常可用。

## 三、三种模式

| 模式 | 什么时候 | 做什么 |
| --- | --- | --- |
| EXPLORE | 用户说「多尝试几种风格」「重做」「重构设计」，或项目还没有 `DESIGN.md` 的决定 | 走下面的完整流程，产出多个方向，**停下来等人选** |
| REFINE | 方向已选定 | 只听 `DESIGN.md`，不再重新发散；改动后仍要截图自检 |
| FIX | 小改、修样式 bug | 直接改，不开新方向，不动整体风格 |

拿不准是哪种模式，按 EXPLORE 对待，并在第一条回复里说明你的判断。

## 四、EXPLORE 流程

| 阶段 | 做什么 | 读哪份 | 产出（放进 `.design/`） |
| --- | --- | --- | --- |
| 0 勘察 | 盘点功能、页面、数据、约束；取真实数据做 fixtures | `dashboard.md`（后台/看板）、`existing-app.md`（项目已有设计规范或测试时） | `00-recon.md`、`fixtures/` |
| 1 发散 | 想 8 个概念，弃掉最先想到的 3 个，选出 N 个（默认 5），过「距离规则」 | `divergence.md`、`directions.md`、`anti-slop.md` | `01-directions.md`，每个方向一份 `DIRECTION.md` |
| 2 原型 | 每个方向各做一个**垂直切片**（总览 + 最密的数据页 + 一个边缘状态 + 手机宽度），用同一份真实数据 | `type-cjk.md`、`dashboard.md` | 每个方向独立目录或独立路由 |
| 2b 自检 | 截图 → 亲眼看 → 写 3 处具体问题 → 修 → 再来一轮，每个方向至少两轮 | `critique.md` | 每个方向的 `critique-log.md` |
| 3 呈现 | 生成并排对比页，诚实写出每个方向的风险与短板，**然后停下** | `divergence.md` 第 8 节 | `review/index.html` |
| 4 收敛 | 人选定后（可以混搭），写 `DESIGN.md`，再完整实现 | `DESIGN.md` 模板 | `DESIGN.md`、`design-decisions.md` |

阶段 3 结束必须停下等人选择，不要自己挑一个继续做下去。

## 五、硬规则

- 不用占位内容：用真实数据、真实中文文案、真实图片。需要照片素材就向用户要，不用外链图库，不用 lorem ipsum，不用 "John Doe"。
- 字体全部自托管，授权必须是已核实的可商用/可嵌入（见 `type-cjk.md`），不依赖 CDN。
- 只动前端表现层。不改数据层、接口、业务逻辑；功能清单是约束，外观不是。
- 变体做在旁边（独立目录或 `/__design/<id>` 路由、独立分支），不删除现有前端。
- 无障碍与性能是底线，不是风格上限：正文对比度 ≥ 4.5:1、焦点可见、键盘可达、尊重 `prefers-reduced-motion`、颜色不是唯一线索。用风格化的方式满足它们，而不是因为它们就放弃风格。
- 不要把「反 AI 味」做成新的模板。见 `anti-slop.md`。
- 做不到的事（缺素材、缺授权、看不了图）要在报告里明说，不要用「看起来不错」带过。

## 六、项目事实（安装后填写）

- 项目名称与用途：（填写）
- 技术栈与运行方式：（填写，以仓库为准）
- 界面语言：（填写，例如 中文）
- 必须保留的功能与页面：（填写，或由阶段 0 勘察后补全）
- 不能碰的东西：（填写，例如 数据层、接口、部署脚本）
- 设计决定记录：[`docs/design-decisions.md`](./docs/design-decisions.md)
- 当前选定的设计：[`DESIGN.md`](./DESIGN.md)（EXPLORE 阶段为空，选定后填写）
