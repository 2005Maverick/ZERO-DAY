// Educational content for the Zero Day Market ledger. Educational only; not investment advice.

export interface LectureContent { summary: string; bodyMd: string; takeaways: [string, string, string]; glossary: { term: string; def: string }[]; check: { question: string; options: [string, string, string]; answer: 0 | 1 | 2; why: string } }

export const LECTURE_CONTENT: Record<string, LectureContent> = {
  V001: {
    summary: 'A stock is a small slice of ownership in a company, and its price can rise, fall, or go to zero.',
    bodyMd: `A **stock** (or share) is a unit of ownership in a company. If a company has 10,00,000 shares and you hold 100, you own 0.01% of it. You do not own its desks or its trucks directly; you own a claim on whatever is left after the company pays its bills and its lenders.

Companies sell shares to raise money without borrowing. Investors buy them hoping the business grows, and sometimes for dividends, which are cash payouts a company may or may not choose to make.

**Worked example.** You buy 100 shares at ₹250 each. Cost: ₹25,000. If the price falls to ₹200, your holding is worth ₹20,000 and you are down ₹5,000, about 20%. If the company fails, shareholders are paid last, after lenders and employees, so the shares can end up worth nothing.

What you get as a shareholder:

- A claim on a share of profits, if the company pays them out
- Usually a vote on major company decisions
- Limited liability: you cannot lose more than you paid for ordinary shares

Prices move all day because buyers and sellers keep disagreeing about what the business is worth. A falling price does not automatically mean the company is bad, and a rising one does not mean it is safe. This is why beginners should treat early trades as practice for staying calm, not as a way to prove they are right.`,
    takeaways: ['A share is a claim on a business, not a lottery ticket; the claim can fall to zero.', 'Shareholders are paid last if a company fails, after lenders and employees.', 'Owning 100 of 10,00,000 shares means owning 0.01% of the company, nothing more.'],
    glossary: [{ term: 'Share', def: 'One unit of ownership in a company.' }, { term: 'Dividend', def: 'A cash payment a company may share with its owners out of profit.' }, { term: 'Limited liability', def: 'You can lose what you invested, but not more than that.' }],
    check: { question: 'You own 100 shares of a company that goes bankrupt. What is most likely?', options: ['You are paid first because you are an owner', 'You are paid last and may get nothing', 'The government covers your loss'], answer: 1, why: 'Shareholders rank behind lenders and employees, so little or nothing may be left for them.' }
  },
  V002: {
    summary: 'A stock price is simply where the latest buyer and seller agreed, driven by expectations about the future.',
    bodyMd: `A stock's price is not decided by a committee. It is the last price at which a buyer and a seller agreed to trade. If more people want to buy than sell, the price is pushed up until sellers are willing; if more want to sell, it is pushed down.

What shapes those wishes is mostly **expectations about future profits**, not today's profit. A company earning less this year can still rise if investors expect strong growth. A company earning a lot can fall if investors expected even more.

**Worked example.** A company earns ₹10 per share each year. Investors expecting steady growth might pay ₹200 per share (20 times earnings). If bad news makes them expect slower growth, they might only pay ₹150, so the price drops 25% even though this year's profit has not changed at all.

Three forces move price:

- **Fundamentals:** profits, debt, growth prospects
- **Expectations:** what is already assumed by the market
- **Sentiment:** fear and greed in the short run

Market cap is price times total shares. A ₹100 stock is not "cheaper" than a ₹5,000 stock; it depends on how many shares exist and what the business earns. Beginners often confuse a low share price with good value, which is a common trap.`,
    takeaways: ['Price is the last agreed trade, not an official measure of worth.', 'A stock can fall on good results if expectations were even higher.', 'A low share price does not mean cheap; compare price to earnings and company size instead.'],
    glossary: [{ term: 'Market cap', def: 'Share price multiplied by the number of shares in existence.' }, { term: 'Expectations', def: 'What investors already assume will happen, and so is already in the price.' }, { term: 'Sentiment', def: 'The overall mood of buyers and sellers, from fearful to greedy.' }],
    check: { question: 'A company reports higher profit than last year, yet its stock falls. Why might this happen?', options: ['Profit was still below what investors expected', 'Stock prices ignore profit completely', 'The exchange made an error'], answer: 0, why: 'Prices reflect expectations, so a result that beats last year but misses hopes can still disappoint.' }
  },
  V003: {
    summary: 'Each candlestick summarises one period of trading: open, high, low and close.',
    bodyMd: `A candlestick shows four prices for one time period (a minute, a day, a week): the **open**, **high**, **low** and **close**.

The thick part is the **body**, running from open to close. The thin lines above and below are **wicks** (or shadows), showing the high and low. By common convention a green body means the close was above the open, and red means below, though some platforms reverse the colours.

**Worked example.** A stock opens at ₹100, rises to ₹108, drops to ₹97, and closes at ₹105. The body spans ₹100 to ₹105 (green). The upper wick reaches ₹108 and the lower wick reaches ₹97. The long lower wick tells you sellers pushed the price down hard, but buyers brought it back.

What to read from a candle:

- A **long body** means one side dominated the period
- **Long wicks** mean price was rejected at those levels
- A tiny body with wicks on both sides (a doji) shows indecision

A single candle is a summary, not a prediction. Wicks and bodies describe what already happened. Beginners often see a "bullish" candle and buy on impulse; one candle, taken alone, has little reliable predictive power.`,
    takeaways: ['Each candle compresses a whole period into four prices: open, high, low, close.', 'Long wicks show where price was pushed away, not where it will go next.', 'One candle alone is a weak signal; look at the context around it.'],
    glossary: [{ term: 'OHLC', def: 'Open, high, low, close: the four prices behind a candle.' }, { term: 'Wick', def: 'The thin line showing the highest or lowest price of the period.' }, { term: 'Doji', def: 'A candle whose open and close are nearly equal.' }, { term: 'Body', def: 'The thick part between the open and close prices.' }],
    check: { question: 'A candle has a very long lower wick and a small body near its high. What did it show?', options: ['Price fell and stayed at the lows', 'Sellers pushed price down but buyers recovered most of it', 'No trading took place'], answer: 1, why: 'A long lower wick means price dropped a lot during the period but closed back near the top.' }
  },
  V004: {
    summary: 'The bid and ask are the best prices to sell and buy; the gap between them is a real cost.',
    bodyMd: `At any moment there are two prices for a stock. The **bid** is the highest price a buyer will pay right now. The **ask** (or offer) is the lowest price a seller will accept. The difference is the **spread**.

If you want to trade immediately, you buy at the ask and sell at the bid. That means you start every trade slightly behind.

**Worked example.** A stock shows bid ₹99.80 and ask ₹100.20. The spread is ₹0.40. If you buy 500 shares at ₹100.20 and sell straight away at ₹99.80, you lose ₹0.40 x 500 = ₹200 without the price changing at all.

Spreads depend on liquidity:

- **Popular, heavily traded stocks** usually have tight spreads, sometimes a single paisa or cent
- **Thinly traded stocks** can have wide spreads, which make short-term trading expensive
- Spreads often widen when markets are panicking or when news breaks

A **market order** trades at whatever is available, so you pay the spread and can get a worse price in a fast market. A **limit order** sets your maximum buy or minimum sell price, which protects you but may not fill. Overtrading is costly partly because you pay the spread every time.`,
    takeaways: ['You buy at the ask and sell at the bid, so every round trip costs the spread.', 'Wide spreads in thin or panicking markets make quick trades expensive.', 'A limit order controls your price; a market order controls only that you trade.'],
    glossary: [{ term: 'Bid', def: 'The highest price a buyer currently offers.' }, { term: 'Ask', def: 'The lowest price a seller currently accepts.' }, { term: 'Spread', def: 'The gap between bid and ask.' }, { term: 'Limit order', def: 'An order that trades only at your price or better.' }],
    check: { question: 'Bid is 49.90 and ask is 50.10. You buy and instantly sell at market. What happens?', options: ['You break even', 'You lose about 0.20 per share', 'You gain 0.20 per share'], answer: 1, why: 'You pay the ask of 50.10 and sell at the bid of 49.90, losing the spread.' }
  },
  V005: {
    summary: 'Volume is how many shares changed hands, and it shows how much conviction sits behind a move.',
    bodyMd: `**Volume** is the number of shares traded in a period. It tells you how many people actually took part in a price move.

A price rise on heavy volume means many buyers were willing to pay up. A rise on thin volume means only a few trades pushed it, so it can reverse easily. Volume does not tell you direction; it tells you how much participation backed the move.

**Worked example.** A stock usually trades about 2,00,000 shares a day. One day it rises 6% on 10,00,000 shares, five times normal. That is a strong signal that something happened, such as news or a large institution buying. Another day it rises 6% on just 50,000 shares; the move is more likely to fade because few people took part.

How to use volume:

- Compare today's volume with the stock's **average volume**, not with other stocks
- Spikes often arrive with news, results, or panic
- A breakout on low volume deserves suspicion

Volume also spikes during panic selling, when many people sell at once. High volume does not mean the move is "right"; it means it is significant. Be careful chasing a stock because volume exploded. By the time you notice, the biggest part of the move may be over.`,
    takeaways: ['Judge volume against the same stock\'s average, not against other stocks.', 'A big move on thin volume is easier to reverse than one with broad participation.', 'A volume spike means significance, not correctness; chasing it late is risky.'],
    glossary: [{ term: 'Volume', def: 'The number of shares traded during a period.' }, { term: 'Average volume', def: 'The typical daily volume over recent weeks.' }, { term: 'Liquidity', def: 'How easily you can buy or sell without moving the price.' }],
    check: { question: 'A stock jumps 5% on volume far below its average. How should you read this?', options: ['As a strong, reliable breakout', 'As a move with weak participation that may fade', 'As proof the company is in trouble'], answer: 1, why: 'Low volume means few traders took part, so the move has less backing and can reverse easily.' }
  },
  V006: {
    summary: 'Prices move when expectations change, not simply when events happen.',
    bodyMd: `Markets move on **new information that changes expectations** about future profits, interest rates, or risk. If something is already widely expected, it is mostly in the price, so when it happens the market may barely react.

Broadly, forces fall into three groups:

- **Company-specific:** earnings, new products, management changes, lawsuits
- **Sector and economy:** interest rates, inflation, oil prices, government policy
- **Sentiment and flows:** fear, greed, and big investors buying or selling

**Worked example.** Everyone expects the central bank to raise rates by 0.25 percentage points. It does exactly that, and stocks barely move. If instead it raised by 0.50, that is a surprise, and prices may drop sharply as investors rethink future borrowing costs. The size of the surprise matters more than the headline.

Markets also move for reasons unrelated to your stock. In a broad sell-off, good companies fall along with bad ones because investors sell what they can, not what they want to.

A common beginner error is to read news and assume the direction is obvious. "Good news, stock goes up" fails often because others read the same news first. Treat the question "what did the market already expect?" as more important than "is this news good?"`,
    takeaways: ['Surprises move prices; expected events are mostly already priced in.', 'In a broad sell-off, strong and weak stocks both fall because investors sell what is easiest.', 'Ask what the market expected before deciding whether news is good or bad.'],
    glossary: [{ term: 'Priced in', def: 'Already reflected in the current price because it was widely expected.' }, { term: 'Interest rate', def: 'The cost of borrowing money, set largely by central banks.' }, { term: 'Surprise', def: 'The gap between what happened and what was expected.' }],
    check: { question: 'A widely expected rate cut happens exactly as forecast. What is the most likely market reaction?', options: ['A huge rally', 'A small reaction, because it was already priced in', 'A crash'], answer: 1, why: 'Expected outcomes are already reflected in prices, so only the surprise element moves them.' }
  },
  V007: {
    summary: 'The order book lists every waiting buy and sell order and shows where supply and demand sit.',
    bodyMd: `The **order book** is a live list of all waiting limit orders for a stock. Buy orders (bids) are stacked from the highest price down; sell orders (asks) are stacked from the lowest price up. The top of the book is the best bid and best ask.

Each level shows a price and a **size**, the number of shares waiting there. This is called **depth**.

**Worked example.** Suppose the asks are: 5,000 shares at ₹100.10, 2,000 at ₹100.20, 10,000 at ₹100.50. You send a market order to buy 8,000 shares. You fill 5,000 at ₹100.10, 2,000 at ₹100.20, and the remaining 1,000 at ₹100.50. Your average price is about ₹100.17, worse than the ₹100.10 you saw on screen. That difference is **slippage**.

What the book tells you:

- Thin depth means a big order moves the price more
- Large resting orders may act as temporary support or resistance, but they can be cancelled in an instant
- Some orders are not displayed, so the book is never the whole picture

Do not treat the book as a promise. Traders place and pull orders constantly. For a beginner, the main lesson is practical: size your order to the depth available, and use limit orders in thin markets.`,
    takeaways: ['A big market order walks up the book and fills at progressively worse prices.', 'Large visible orders can vanish in a moment, so they are not guarantees.', 'Thin depth means higher slippage, so use limit orders in illiquid stocks.'],
    glossary: [{ term: 'Order book', def: 'The live list of waiting buy and sell limit orders.' }, { term: 'Depth', def: 'How many shares are waiting at each price level.' }, { term: 'Slippage', def: 'The difference between the price you expected and the price you got.' }],
    check: { question: 'You buy 8,000 shares with a market order but only 5,000 are offered at the best ask. What happens?', options: ['The order is cancelled automatically', 'The rest fills at higher ask prices', 'The rest fills at the best ask anyway'], answer: 1, why: 'A market order keeps consuming the next-best asks, so later shares cost more.' }
  },
  V008: {
    summary: 'The tape is the running record of trades; it shows what actually executed, in real time.',
    bodyMd: `"The tape" is the stream of completed trades: each line shows a price, a size and a time. The name comes from the old paper ticker tape. Today it is a live list on a trading screen.

The tape matters because it shows what **really traded**, as opposed to the order book, which shows only intentions.

**Worked example.** A stock is quoted at bid ₹50.00, ask ₹50.05. On the tape you see a run of trades printing at ₹50.05 and above: 300, 1,200, 800 shares in a few seconds. Buyers are paying the ask, meaning they are willing to cross the spread to get filled. Then trades start printing at ₹50.00 and below, and sellers are in control. The pace and the side of the trades give a short-term sense of pressure.

Things people look for:

- **Speed:** a sudden burst of prints often follows news
- **Size:** unusually large prints can signal big participants
- **Side:** trades at the ask suggest eager buyers, at the bid eager sellers

Reading the tape is a short-term skill used mostly by active day traders, and it is easy to overread. Prints can be split into many pieces by algorithms, and one large print can be a single transfer between two institutions with no directional meaning. For beginners, it is mainly a way to see that price is a series of real, noisy decisions.`,
    takeaways: ['The tape records what executed; the order book only shows what is waiting.', 'Trades printing at the ask suggest eager buyers; at the bid, eager sellers.', 'Tape reading is short-term and noisy, so avoid over-trusting a handful of prints.'],
    glossary: [{ term: 'Tape', def: 'The live list of completed trades with price, size and time.' }, { term: 'Print', def: 'A single executed trade shown on the tape.' }, { term: 'Algorithm', def: 'A program that places orders automatically, often in small pieces.' }],
    check: { question: 'What does the tape show that the order book does not?', options: ['Trades that have actually happened', 'Every order that will ever be placed', 'Which stocks will rise tomorrow'], answer: 0, why: 'The tape lists executed trades, whereas the order book lists only unexecuted orders.' }
  },
  V009: {
    summary: 'Sectors group similar companies, and many stocks in a sector move together.',
    bodyMd: `A **sector** is a group of companies in a similar line of business: banking, information technology, energy, pharmaceuticals, consumer goods, and so on. Stocks in the same sector tend to react to the same forces, so they often rise and fall together.

Different sectors respond to different conditions:

- **Banks** often benefit when the economy is growing and loans are being repaid
- **Energy** companies follow oil and gas prices
- **IT services** firms in India earn in dollars, so a weaker rupee can help their reported earnings
- **Consumer staples** (food, soap) tend to be steadier because people keep buying them in downturns

**Worked example.** Suppose you hold five stocks, all banks, each worth ₹20,000 (total ₹1,00,000). A banking scare hits and the whole sector falls 12%. Even though you own five different companies, you lose about ₹12,000. You thought you were diversified, but you held a single sector bet five times.

Sector rotation describes money moving from one sector to another as conditions change. It is easy to see in hindsight and hard to time in advance.

Practical use: before adding a new position, check which sector it belongs to and how much of your money already depends on that sector. Many "different" stocks are secretly the same bet.`,
    takeaways: ['Five stocks in one sector can behave like one large position.', 'Different sectors react to different forces, such as oil, rates or the currency.', 'Check sector exposure before adding a position, not after a loss.'],
    glossary: [{ term: 'Sector', def: 'A group of companies in a similar industry.' }, { term: 'Sector rotation', def: 'Money shifting from one sector to another as conditions change.' }, { term: 'Concentration', def: 'Having too much of your money tied to one company or theme.' }],
    check: { question: 'You own five different bank stocks. A sector-wide banking scare hits. What is the risk?', options: ['They will all fall together, so you are less diversified than you think', 'Only one of them will fall', 'Banks are never affected by scares'], answer: 0, why: 'Stocks in the same sector share the same drivers, so they tend to fall together.' }
  },
  V010: {
    summary: 'News moves prices fast, and the first reaction is often wrong or already over by the time you act.',
    bodyMd: `When news arrives, professional traders and algorithms react in milliseconds. By the time a headline reaches your phone, the first jump is usually done. Chasing it often means buying near a short-term high or selling near a short-term low.

Prices respond to the **surprise**, not the headline. Good news that was expected can lift a stock very little. Bad news that was feared can even cause a rally, because the worst case did not happen.

**Worked example.** A stock closes at ₹400. Analysts expected quarterly profit growth of 10%, and the company reports 8%. The stock gaps down to ₹372 (down 7%) at the open. A beginner sees red, panic sells at ₹372, then watches it drift back to ₹390 by afternoon. The first move overshot, and the seller locked in the worst price.

Sensible habits around news:

- Ask what was expected, and how big the surprise is
- Wait for the first volatile minutes or hours to settle before acting
- Remember that rumours and headlines can be wrong or later corrected
- Decide your plan before the news, not during it

Reacting to every headline is a form of overtrading. Fast, emotional decisions after news are among the most common reasons beginners lose money.`,
    takeaways: ['By the time you read a headline, professionals have usually already traded it.', 'The first reaction often overshoots, so panic-selling into it can lock in the worst price.', 'Write down your plan before news events instead of improvising during them.'],
    glossary: [{ term: 'Gap', def: 'When a stock opens well above or below its previous close.' }, { term: 'Overshoot', def: 'A price move that goes further than the news justifies, then partly reverses.' }, { term: 'Analyst consensus', def: 'The average forecast from professional analysts.' }],
    check: { question: 'A stock gaps down 7% on slightly disappointing results. Which response best fits good discipline?', options: ['Sell immediately at any price', 'Pause, check how the result compares with expectations, and follow your plan', 'Double your position at once'], answer: 1, why: 'Initial reactions often overshoot, and deciding calmly against a plan avoids panic decisions.' }
  },
  V011: {
    summary: 'Bull and bear markets describe long rising and falling phases, and each feels different from the inside.',
    bodyMd: `A **bull market** is a sustained rise in prices; a **bear market** is a sustained fall. A common rule of thumb defines a bear market as a drop of 20% or more from a recent peak, though the label is a convention, not a law.

The names do not predict anything. They describe what has already happened, and nobody can reliably say in the moment which one you are in.

**Worked example.** An index peaks at 20,000, then falls to 15,000. That is a 25% fall, so it qualifies as a bear market. To get back to 20,000 from 15,000, it needs to rise 33%, not 25%. Losses are harder to recover than they look: a 50% fall requires a 100% gain to break even.

How people behave:

- In bull markets, confidence grows, people take bigger risks, and many think they are smarter than they are
- In bear markets, fear grows, and many sell near the bottom, then miss the recovery
- Bear markets include sharp rallies (bear-market rallies) that trick people into thinking the worst is over

History shows markets have recovered from past declines, but that is not a promise for any single stock or time frame, and recoveries can take years. The practical lesson is to size positions so that a bear market does not force you to sell at the worst time.`,
    takeaways: ['A fall of 25% needs a 33% rise to recover, and a 50% fall needs 100%.', 'Bull markets breed overconfidence; bear markets breed panic selling near lows.', 'Nobody can reliably label a phase in real time, so plan for both.'],
    glossary: [{ term: 'Bull market', def: 'A sustained period of rising prices.' }, { term: 'Bear market', def: 'A sustained fall, commonly 20% or more from a peak.' }, { term: 'Drawdown', def: 'The fall from a peak to a later low.' }],
    check: { question: 'A portfolio falls 50%. What gain is needed to get back to its starting value?', options: ['50%', '75%', '100%'], answer: 2, why: 'Halving 100 gives 50, and doubling 50 (a 100% gain) is needed to return to 100.' }
  },
  V012: {
    summary: 'Your time horizon decides which risks matter and which tools make sense.',
    bodyMd: `A **time horizon** is how long you plan to hold a position. The same stock can be a sensible choice for one horizon and a terrible one for another.

Roughly speaking:

- **Day trading:** positions opened and closed the same day. Costs and noise matter most, and most beginners lose money at it
- **Swing trading:** days to weeks, relying on price patterns and short-term momentum
- **Investing:** years, relying on the business growing and earning

**Worked example.** You buy a stock at ₹500 intending to hold five years because you like the business. After a week it drops to ₹470 (down 6%). If you are a swing trader with a ₹480 exit, you are out. If you are a long-term holder, a 6% dip in a week is ordinary noise. The problem comes when people **switch horizons midway**: they buy as a short-term trade, it falls, and they relabel it a "long-term investment" to avoid taking a loss.

Guidelines:

- Write your horizon and your exit conditions before you buy
- Money you will need within a few years generally should not sit in volatile stocks
- Shorter horizons mean more trades, which means more costs and more chances for emotional mistakes

Choose the horizon you can actually stick to when you are losing money, not the one that sounds exciting.`,
    takeaways: ['Decide your horizon and exit before buying, not after the price moves against you.', 'Relabelling a failed short-term trade as a long-term investment is a common self-deception.', 'Shorter horizons bring more costs and more emotional decisions.'],
    glossary: [{ term: 'Time horizon', def: 'How long you intend to hold a position.' }, { term: 'Day trading', def: 'Opening and closing positions within the same day.' }, { term: 'Swing trading', def: 'Holding for days to weeks to capture a price swing.' }],
    check: { question: 'You bought for a quick trade, it falls, and you decide it is now a long-term investment. What is this?', options: ['Smart flexibility', 'Switching horizons to avoid taking a loss', 'A required rule of investing'], answer: 1, why: 'Changing the stated purpose after a loss is a way of avoiding the decision your original plan required.' }
  },
  V013: {
    summary: 'Every trade trades potential gain against potential loss, and the ratio matters as much as the win rate.',
    bodyMd: `**Risk** is how much you can lose on a trade; **reward** is how much you can gain. The **risk/reward ratio** compares them. If you risk ₹1,000 to make ₹3,000, the ratio is 1:3.

A higher ratio means you can be wrong more often and still do fine. But no setup gives high reward with low risk for free. Bigger potential rewards usually come with a lower chance of success.

**Worked example.** Trader A risks ₹1,000 to make ₹1,000 and wins 50% of trades. Over 10 trades: 5 wins (+₹5,000), 5 losses (-₹5,000), net ₹0 before costs. Trader B risks ₹1,000 to make ₹2,000 and wins only 40%. Over 10 trades: 4 wins (+₹8,000), 6 losses (-₹6,000), net +₹2,000 before costs. B is right less often yet comes out ahead. Costs and spreads reduce both results.

Remember:

- Decide your **exit price for a loss** before you enter
- Small, frequent wins with a rare huge loss can feel good and still lose money overall
- Risk is not only the chance of loss; it is also how large the loss can be

Many beginners fixate on being right. Professionals usually think first about how much they could lose if wrong. Surviving a losing streak is what lets you keep playing.`,
    takeaways: ['A 40% win rate with 1:2 risk/reward can beat a 50% win rate with 1:1 before costs.', 'Define your loss exit before entry, not after the price falls.', 'Many small wins and one huge loss can still add up to a net loss.'],
    glossary: [{ term: 'Risk/reward ratio', def: 'Potential loss compared with potential gain on a trade.' }, { term: 'Win rate', def: 'The share of trades that make money.' }, { term: 'Expectancy', def: 'The average amount you expect to make or lose per trade over many trades.' }],
    check: { question: 'Which result is possible with a 40% win rate?', options: ['Never profitable, no matter the risk/reward', 'Profitable if wins are larger than losses', 'Always a loss'], answer: 1, why: 'If average wins are large enough relative to losses, a lower win rate can still produce a net gain.' }
  },
  V014: {
    summary: 'Position size decides how much one mistake can hurt; oversized positions turn ordinary losses into disasters.',
    bodyMd: `**Position sizing** means deciding how much money to put into one trade. It is often more important than choosing which stock to buy.

A common rule of thumb is to risk only a small percentage of your account, such as 1% to 2%, on any single trade. That is a risk-management convention, not a guarantee of safety.

**Worked example.** Your account is ₹1,00,000 and you accept a maximum loss of 1% = ₹1,000 per trade. You plan to buy at ₹200 and exit if the price falls to ₹190, a ₹10 risk per share. Position size = ₹1,000 / ₹10 = 100 shares, costing ₹20,000. Note the capital used (₹20,000) is not the same as the amount risked (₹1,000). If you instead bought 500 shares "because you feel sure", a drop to ₹190 would cost ₹5,000, five times your plan.

Why oversizing hurts:

- A loss feels much bigger, which pushes you toward panic selling
- A large loss can pull you into **revenge trading**: bigger bets to win it back
- A string of losses can end your account before skill has a chance to show

The more certain you feel, the more careful you should be. Confidence is a feeling, not evidence. Small positions keep your decisions clear when the market turns against you.`,
    takeaways: ['Size from the loss you accept, using risk per share, not from how confident you feel.', 'Money invested and money at risk are different numbers.', 'Oversized positions are a main trigger for panic selling and revenge trading.'],
    glossary: [{ term: 'Position size', def: 'The amount of money or number of shares in one trade.' }, { term: 'Risk per trade', def: 'The most you accept losing if the trade fails.' }, { term: 'Revenge trading', def: 'Taking larger or rash trades to win back a loss.' }],
    check: { question: 'Account is ₹1,00,000, risk limit 1%, entry ₹200, exit ₹190. How many shares?', options: ['100', '500', '1,000'], answer: 0, why: 'Risk is ₹1,000 and each share risks ₹10, so ₹1,000 / ₹10 = 100 shares.' }
  },
  V015: {
    summary: 'A stop loss is a pre-set exit that limits damage, but it is not a perfect guarantee.',
    bodyMd: `A **stop loss** is an order or rule to exit a trade if the price reaches a level you chose in advance. Its purpose is to cap the loss while your head is clear, instead of deciding in the middle of fear.

Where you place it matters. A stop that is too tight gets triggered by ordinary noise. One that is too wide risks more than you planned. A reasonable stop sits where your idea would clearly be wrong, then you size the position around it (see position sizing).

**Worked example.** You buy at ₹120 and set a stop at ₹114, a risk of ₹6 per share. The stock dips to ₹113.50 in a quick drop and your stop order fills at ₹113.20 because prices jumped past your level. This is **slippage**. You lost ₹6.80 per share, slightly more than planned. Without a stop, you might have held a falling stock while hoping, and a loss of ₹6 can become ₹30.

Points to remember:

- A stop-market order exits at the next available price, which can be worse during gaps or crashes
- Do not **move the stop further away** after the price approaches it; that defeats the purpose
- A stop is a plan, not a prediction

The goal is not to avoid every loss, since losses are part of trading. The goal is to keep each one small enough that you can continue.`,
    takeaways: ['Set the stop where your idea is clearly wrong, then size the position to match.', 'Stops can fill worse than planned in gaps and fast markets.', 'Moving a stop farther away as price approaches it cancels its protection.'],
    glossary: [{ term: 'Stop loss', def: 'A pre-set exit level that limits a loss.' }, { term: 'Gap risk', def: 'The chance price jumps past your stop and fills at a worse level.' }, { term: 'Noise', def: 'Small random price moves that carry no real information.' }],
    check: { question: 'Price approaches your stop, so you move the stop lower to "give it room". What is the problem?', options: ['Nothing, it is smart flexibility', 'You are abandoning your plan and enlarging the loss you accepted', 'Stops can never be moved by law'], answer: 1, why: 'Moving the stop away turns a planned small loss into an open-ended one, driven by hope.' }
  },
  V016: {
    summary: 'Diversification spreads risk so that one failure does not decide your outcome.',
    bodyMd: `**Diversification** means not putting all your money into one stock or one idea. The aim is that when one holding fails, others cushion the blow.

It works only if your holdings do not all move together. Owning ten tech stocks is much less diversified than it sounds, because they share the same risks. Mixing sectors, company sizes, and asset types (such as shares and bonds) helps more.

**Worked example.** You put ₹1,00,000 into one stock and it falls 40%: you lose ₹40,000. Alternatively you split it into ten equal ₹10,000 positions across different sectors. If one falls 40% you lose ₹4,000, and the other nine are unaffected. If your single stock instead doubles, you would have made ₹1,00,000, while the spread portfolio would have made ₹10,000 from that stock alone. Diversification gives up some upside to reduce the chance of ruin.

Limits of diversification:

- It cannot protect you from broad market crashes, where nearly everything falls together
- **Over-diversifying** into dozens of tiny holdings can dilute any benefit and make tracking harder
- It does not fix bad position sizing or poor decisions

Averaging down into a single losing stock does the opposite: it concentrates more money into the very position that is hurting you.`,
    takeaways: ['Ten stocks in one sector are closer to one bet than ten.', 'Diversification trades away some upside to reduce the chance of one failure ruining you.', 'It does not protect against market-wide crashes, and averaging down concentrates risk instead.'],
    glossary: [{ term: 'Diversification', def: 'Spreading money across holdings that do not all move together.' }, { term: 'Correlation', def: 'How closely two assets tend to move together.' }, { term: 'Averaging down', def: 'Buying more of a falling holding to lower your average price.' }],
    check: { question: 'Which portfolio is best diversified?', options: ['Ten stocks in one sector', 'Ten stocks across several unrelated sectors', 'One stock you believe in strongly'], answer: 1, why: 'Holdings that are driven by different forces are less likely to fall at the same time.' }
  },
  V017: {
    summary: 'Investors, traders and speculators think differently, and mixing their rules is a common source of loss.',
    bodyMd: `People enter markets with different mindsets, and each plays by different rules.

- **The investor** buys a business to own for years. They care about earnings, debt, and the long-term story, and they expect price swings along the way.
- **The trader** aims to profit from price moves over days or weeks. They care about entry, exit, and risk limits more than the business itself.
- **The speculator** bets on an uncertain outcome, such as a rumour or a very early-stage company, accepting a high chance of loss for a possible large gain.

None of these is automatically wrong. The problem is mixing them up.

**Worked example.** You buy a stock at ₹300 as a quick trade with a stop at ₹285. It falls to ₹285, but you do not sell, telling yourself "I am an investor now". It falls to ₹220. Then you buy more to "average down", turning a ₹15 planned loss into a ₹80 loss on a bigger position. You started as a trader and ended up as a hopeful, unplanned speculator.

Questions to ask before every trade:

- Which mindset am I using?
- What would make me exit?
- Would I be comfortable if this became a long hold?

Pick one role per trade and keep the rules that belong to it.`,
    takeaways: ['Each mindset has its own rules for entry, exit and acceptable risk.', 'Switching mindsets after a loss is one of the most expensive habits.', 'Name your role before the trade and write down what would make you exit.'],
    glossary: [{ term: 'Investor', def: 'Someone buying a business to hold for years.' }, { term: 'Trader', def: 'Someone seeking profit from price moves over a shorter period.' }, { term: 'Speculator', def: 'Someone taking a high-risk bet on an uncertain outcome.' }],
    check: { question: 'A trader refuses to sell at a pre-set stop and calls themselves an investor. This is best described as:', options: ['Disciplined behaviour', 'Switching roles to avoid a loss', 'A way to guarantee profit later'], answer: 1, why: 'Changing identity after the price moves against you breaks the plan that defined the trade.' }
  },
  V018: {
    summary: 'Predictable mental shortcuts, not lack of intelligence, push traders into costly mistakes.',
    bodyMd: `Research in behavioural finance shows consistent patterns in how people trade badly.

- **Loss aversion and the disposition effect:** losses hurt more than equal gains please us. Shefrin and Statman (1985) described the tendency to sell winners too early and hold losers too long. Odean (1998) found this pattern in real brokerage accounts.
- **Overconfidence and overtrading:** Barber and Odean (2000) found that households who traded most earned noticeably lower net returns, largely because of costs and poor timing.
- **Anchoring:** fixating on a reference number, such as the price you paid, rather than the current facts.
- **Recency:** assuming the recent past will continue, so a rising stock "must" keep rising.
- **Herding:** copying the crowd because it feels safer than thinking alone.

**Worked example.** You buy at ₹100. It drops to ₹70. You think "I will sell when it gets back to ₹100", anchored to your purchase price. The market does not know or care what you paid. The useful question is: "If I had cash today, would I buy this at ₹70?" If not, holding is a decision you are making only to avoid admitting a loss.

You cannot remove these biases. You can build rules, such as pre-set exits and size limits, that reduce how much they steer you.`,
    takeaways: ['The disposition effect: people sell winners too soon and hold losers too long (Shefrin & Statman 1985; Odean 1998).', 'Trading more often tended to lower net returns in Barber & Odean (2000).', 'Ask "would I buy this at today\'s price?" to break the anchor of your purchase price.'],
    glossary: [{ term: 'Loss aversion', def: 'Feeling the pain of a loss more strongly than the pleasure of an equal gain.' }, { term: 'Anchoring', def: 'Relying too heavily on one reference number, like your buy price.' }, { term: 'Herding', def: 'Following the crowd instead of your own analysis.' }, { term: 'Recency bias', def: 'Over-weighting recent events when judging the future.' }],
    check: { question: 'You refuse to sell a loser until it "gets back to what I paid". Which bias is at work?', options: ['Anchoring and loss aversion', 'Herding', 'Perfect rationality'], answer: 0, why: 'Your buy price is an irrelevant anchor, and holding to avoid realising a loss is classic loss aversion.' }
  },
  V019: {
    summary: 'A balance sheet shows what a company owns, what it owes, and what is left for shareholders.',
    bodyMd: `A **balance sheet** is a snapshot of a company's finances on one date. It rests on a simple equation:

**Assets = Liabilities + Shareholders' equity**

- **Assets:** what the company owns, such as cash, inventory, buildings, and money customers owe it
- **Liabilities:** what it owes, such as loans and bills to suppliers
- **Equity:** what would belong to shareholders if assets were sold and all liabilities paid

**Worked example.** Company A has assets of ₹500 crore and liabilities of ₹400 crore, so equity is ₹100 crore. Company B has the same ₹500 crore of assets but only ₹100 crore of liabilities, giving equity of ₹400 crore. If both lose ₹150 crore of asset value in a downturn, A's equity drops to negative ₹50 crore and it may be unable to pay its lenders. B still has ₹250 crore of equity. Debt makes a company more fragile when conditions worsen.

Useful quick checks:

- **Debt versus equity:** high debt means high risk, especially if interest rates rise
- **Cash versus short-term debts:** can the company pay what is due soon?
- Assets listed at cost may be worth more or less than the number shown

A balance sheet does not tell you whether a stock is cheap. It tells you how strong the foundation is, which matters most when times get hard.`,
    takeaways: ['Assets = Liabilities + Equity; equity is what is left for shareholders.', 'Two firms with identical assets can have very different risk depending on debt.', 'Compare cash with short-term debts to see if a company can survive a bad year.'],
    glossary: [{ term: 'Asset', def: 'Something the company owns that has value.' }, { term: 'Liability', def: 'Money the company owes.' }, { term: 'Equity', def: 'Assets minus liabilities; the shareholders\' residual claim.' }, { term: 'Leverage', def: 'Using borrowed money, which magnifies both gains and losses.' }],
    check: { question: 'A company has assets of ₹800 crore and liabilities of ₹300 crore. What is its equity?', options: ['₹500 crore', '₹1,100 crore', '₹300 crore'], answer: 0, why: 'Equity = assets minus liabilities, so ₹800 crore minus ₹300 crore is ₹500 crore.' }
  },
  V020: {
    summary: 'The P/E ratio compares price with profit per share, and it is a starting point, not a verdict.',
    bodyMd: `The **price-to-earnings (P/E) ratio** is the share price divided by earnings per share (EPS). It tells you how many rupees or dollars investors pay for each 1 of yearly profit.

**Worked example.** A stock trades at ₹300 and earned ₹15 per share over the past year. P/E = 300 / 15 = **20**. Investors pay 20 times annual earnings. Another stock at ₹300 earning ₹5 per share has a P/E of 60.

What does a P/E tell you?

- A **high P/E** usually means investors expect strong growth, or they are being optimistic
- A **low P/E** might mean the stock is cheap, or that the market expects profits to fall (a "value trap")
- It makes sense to compare P/Es **within the same sector**, since banks and software firms are valued differently
- A company with losses has no meaningful P/E

Limits to keep in mind:

- Earnings can be volatile or affected by one-off items
- It ignores debt, growth, and quality of the business
- A stock with a "low P/E" can still fall further

P/E is a quick way to judge how much optimism is built into a price. Use it to ask better questions, such as "why is the market paying this much?", rather than as a buy or sell signal by itself.`,
    takeaways: ['P/E = share price divided by earnings per share; 300 / 15 gives 20.', 'A low P/E is not automatically cheap; it may reflect expected falling profits.', 'Compare P/E only with similar companies in the same sector.'],
    glossary: [{ term: 'EPS', def: 'Earnings per share: profit divided by the number of shares.' }, { term: 'P/E ratio', def: 'Price divided by earnings per share.' }, { term: 'Value trap', def: 'A stock that looks cheap but stays cheap because its business is deteriorating.' }],
    check: { question: 'A stock is at ₹240 with EPS of ₹8. What is the P/E?', options: ['20', '30', '1,920'], answer: 1, why: 'P/E = price / EPS = 240 / 8 = 30.' }
  },
  V021: {
    summary: 'Earnings season brings big moves, driven by the gap between results and expectations.',
    bodyMd: `Listed companies report results every quarter, called **earnings**. Prices often jump or drop on these days, sometimes by 5% to 15% or more, because the report resets expectations.

What matters is the **surprise**: the actual result compared with what analysts forecast, known as the **consensus**. Beating a low forecast can lift a stock, and missing a high one can sink it. Guidance, the company's outlook for future quarters, often matters as much as the quarter just reported.

**Worked example.** Analysts expect EPS of ₹10. The company reports ₹10.40, a beat, and the stock opens up 4%. But management says next quarter will be weaker, and the stock reverses to close down 3%. Another day, a company reports ₹9 against ₹10 expected but says orders are recovering, and the stock rises. Headlines say "profit falls", yet prices rise.

Things to know:

- Prices can gap, so a stop loss may fill far from your level
- Implied moves in options markets show how large a swing traders expect
- Holding a position through earnings is a gamble, not a skill

Many beginners try to guess the result and bet on it. Without an edge, that is closer to a coin flip with a wide payoff. A reasonable discipline is to reduce your size, or stay out, when you cannot afford a gap against you.`,
    takeaways: ['Results are judged against expectations, so "profit fell" can still be a rally day.', 'Guidance about future quarters can outweigh the quarter just reported.', 'Gaps can jump past stop losses, so reduce size or skip trades that straddle results.'],
    glossary: [{ term: 'Consensus', def: 'The average analyst forecast for a result.' }, { term: 'Guidance', def: 'The company\'s own outlook for future results.' }, { term: 'Earnings surprise', def: 'The difference between the actual result and the consensus.' }],
    check: { question: 'A company beats EPS forecasts but gives weak guidance. What can happen?', options: ['The stock must rise', 'The stock may fall despite the beat', 'Trading is halted'], answer: 1, why: 'Investors price future profits, so a weak outlook can outweigh a strong past quarter.' }
  },
  V022: {
    summary: 'Interest rates, oil, and currencies ripple through whole economies and every stock in them.',
    bodyMd: `Some forces affect nearly all companies, not just one. Three important ones:

**Interest rates.** When central banks raise rates, borrowing costs more. Companies with heavy debt pay more interest, and safer assets such as bank deposits and bonds become more attractive compared with stocks. Rising rates often pressure stock prices, especially high-growth companies whose profits are far in the future.

**Oil.** Oil is a cost for airlines, paints, and transport, and income for oil producers. India imports most of its oil, so higher oil prices can widen the trade deficit, push up inflation, and weaken the rupee.

**Currency.** A weaker rupee makes imports costlier, but helps exporters who earn in dollars, such as IT services firms.

**Worked example.** Oil rises from $70 to $90 a barrel (a rise of about 29%). An airline whose fuel is 30% of costs sees a large cost jump and its stock may fall. An oil producer sees higher revenue per barrel, and its stock may rise. The same news is good for one and bad for another.

Remember:

- Effects are rarely one-way or instant; reactions depend on what was expected
- Macro forecasting is hard even for professionals
- Check how a stock's business connects to the macro force before assuming an effect

Use macro as context for risks, not as a crystal ball.`,
    takeaways: ['The same oil move can help one sector and hurt another.', 'Higher rates tend to pressure indebted and high-growth companies the most.', 'A weaker rupee tends to help dollar-earning exporters and hurt importers.'],
    glossary: [{ term: 'Inflation', def: 'The general rise in prices over time.' }, { term: 'Central bank', def: 'The institution that sets policy rates, such as the RBI or the US Federal Reserve.' }, { term: 'Exporter', def: 'A company that sells goods or services abroad, often earning in foreign currency.' }],
    check: { question: 'The rupee weakens against the dollar. Which business most plausibly benefits?', options: ['An importer of electronics', 'An IT services firm earning in dollars', 'A company with large dollar debt'], answer: 1, why: 'Dollar revenue converts into more rupees when the rupee weakens, while importers and dollar borrowers pay more.' }
  },
  V023: {
    summary: 'Crises tend to follow a pattern of boom, shock, panic and aftermath, and panic is when mistakes are made.',
    bodyMd: `Financial crises differ in detail, but many share a rough sequence:

1. **Boom:** easy credit and rising prices create confidence and heavy borrowing
2. **Shock:** something exposes weakness, such as defaults, a failed bank, or a surprising event
3. **Panic:** people sell because others are selling; correlations jump and almost everything falls together
4. **Aftermath:** policy responses, forced sales, and slow recovery

Historical examples include the 1929 crash, the 2008 global financial crisis, and the March 2020 Covid sell-off, when many markets fell by about a third within weeks. Each looked different, and none was perfectly predicted.

**Worked example.** You hold ₹2,00,000 of stocks and the market falls 30% in a month: your holding is ₹1,40,000. Panic says "sell before it gets worse". If you sell, you lock in a ₹60,000 loss and need to guess when to return. If you borrowed to buy, you may face a margin call and be forced to sell at the worst prices. Those who sold at the lows in past crashes often missed the recovery.

Preparation beats prediction:

- Keep positions small enough that a crash will not force a sale
- Avoid leverage you cannot survive being wrong on
- Write down in advance what you will do in a 30% fall

Nobody can promise recovery, but panic selling turns a temporary fall into a permanent loss.`,
    takeaways: ['In panic phases, diversification weakens because nearly everything falls together.', 'Leverage can force you to sell at the bottom through a margin call.', 'Decide your crash plan in advance; panic is a poor time to design one.'],
    glossary: [{ term: 'Margin call', def: 'A broker demand to add money or sell when losses on borrowed positions grow too large.' }, { term: 'Leverage', def: 'Using borrowed money to hold a larger position than your cash allows.' }, { term: 'Contagion', def: 'Spread of trouble from one part of the market to others.' }],
    check: { question: 'Why can leverage be dangerous in a crash?', options: ['It can force sales at the lowest prices through margin calls', 'It makes stocks fall more slowly', 'It eliminates losses'], answer: 0, why: 'Borrowed positions can be closed by the broker during a fall, locking in losses at the worst moment.' }
  },
  V024: {
    summary: 'Good trading is a repeatable process: understand, size, plan the exit, and manage yourself.',
    bodyMd: `Everything in this course connects into one routine you can follow under pressure.

1. **Understand the setting.** What drives this stock (sector, news, earnings)? What does the market already expect?
2. **Choose a role and horizon.** Trader, investor or speculator? How long, and why?
3. **Plan the exit before entering.** Where is your idea clearly wrong? That is your stop.
4. **Size the position.** Risk a small amount, such as 1% of the account, based on the distance to the stop.
5. **Check your concentration.** Do you already own something that moves with this?
6. **Execute with a limit order** if the spread or depth is thin.
7. **Follow the plan.** No moving stops, no averaging down, no revenge trade.
8. **Review afterwards.** Was the process followed, whatever the outcome?

**Worked example.** Account ₹1,00,000. You buy at ₹150 with a stop at ₹141 (₹9 risk). With 1% risk (₹1,000), you buy 111 shares, about ₹16,650. The stock hits your stop; you lose about ₹1,000 and stay calm because it was planned. A single loss does not end you. A rule-breaking loss of ₹10,000 might.

Process quality and outcome quality are different. You can follow a good process and lose, or break the rules and win by luck. Over many trades, only the process can be improved.`,
    takeaways: ['Plan the exit and size the position before entering, not after the price moves.', 'Judge a trade by whether you followed your process, not just whether it made money.', 'Small planned losses keep you in the game; rule-breaking losses end it.'],
    glossary: [{ term: 'Process', def: 'The repeatable set of steps you follow for every trade.' }, { term: 'Trade journal', def: 'A written record of your trades and the reasons behind them.' }, { term: 'Discipline', def: 'Following your plan even when emotions pull the other way.' }],
    check: { question: 'You follow your plan exactly and the trade hits its stop. How should you view it?', options: ['A failure of process', 'An acceptable planned loss', 'Proof you should abandon the plan'], answer: 1, why: 'Losses within your risk limits are expected costs of trading, and following the plan is what you control.' }
  }
}

export interface PatternContent { summary: string; bodyMd: string; howToSpot: string[]; failureMode: string }

export const PATTERN_CONTENT: Record<string, PatternContent> = {
  'PAT-001': {
    summary: 'Three peaks with a higher middle one, said to signal a possible turn from rising to falling prices.',
    bodyMd: `The **head and shoulders** is a chart shape that traders say may mark the end of an uptrend. It has three peaks: a left shoulder, a higher head, and a right shoulder at roughly the same height as the left. A line joining the two dips between the peaks is the **neckline**.

The usual story is that buyers push to a new high (the head) but cannot do it again, and when the price breaks below the neckline, sellers take control. Some traders measure the height from head to neckline and project it downward as a target.

**Honest caveat.** Chart patterns are subjective, and two people can draw different necklines on the same chart. They are drawn after the fact, and in real time many shapes that look like head and shoulders never complete. Studies of technical patterns have given mixed results, and trading costs can erase any small edge.

Treat it as a hypothesis, not a signal: it is a reason to watch more closely and to check your risk, not a reason to short or sell everything.`,
    howToSpot: ['A clear prior uptrend before the pattern forms', 'Three peaks, the middle one the highest, the two outer ones roughly level', 'A neckline connecting the two lows between the peaks', 'Volume often fades on the right shoulder', 'A decisive close below the neckline before treating it as confirmed'],
    failureMode: 'Price dips toward the neckline, then rebounds and makes new highs, trapping those who sold or shorted early. The pattern may also never complete, and a neckline break can be a false break that quickly reverses.'
  },
  'PAT-002': {
    summary: 'Price fails twice at the same level, or holds twice, hinting that a trend may be tiring.',
    bodyMd: `A **double top** looks like the letter M: price rises to a peak, falls back, rises to about the same level again, and fails. A **double bottom** is the mirror image, a W shape, where price falls to a low, rebounds, and tests the same low before turning up.

The idea is that the level acts as a ceiling (or a floor) because many traders see it and act on it. If price cannot get through the second time, some traders conclude the trend has run out of energy. A break below the middle low of a double top, or above the middle high of a double bottom, is often used as confirmation.

**Honest caveat.** Support and resistance are not walls; they are areas where trading activity has been heavy. Prices often break through them, and a double top that fails to confirm is just a pause in an uptrend. Many apparent double tops form in the middle of sideways noise. Measuring "roughly the same level" is also a judgement call.

Use it as context. A small stop just beyond the pattern can limit damage if you try trading it, and expecting a perfect outcome is a mistake.`,
    howToSpot: ['Two peaks (or two lows) within a small percentage of each other', 'A clear dip or bounce between them', 'Some time between the two tests, usually several weeks on a daily chart', 'Confirmation only after price passes the middle low (top) or middle high (bottom)', 'Weaker volume on the second attempt is often noted, but is not reliable'],
    failureMode: 'The second test breaks through the level, and price continues in the original direction. Traders who acted on the "M" or "W" before confirmation are caught on the wrong side, and a break of the level can be sharp.'
  },
  'PAT-003': {
    summary: 'A sharp rise, a short drifting pause, then a possible continuation upward.',
    bodyMd: `A **bull flag** is a continuation pattern. First comes a steep rise, called the **pole**. Then price drifts sideways or slightly down in a narrow, tilted channel, the **flag**, usually on lower volume. The pattern assumes buyers are catching their breath and that price may break above the flag and continue upward.

Some traders use the pole's height as a rough target above the breakout. That target is a convention, not a rule that markets follow.

**Honest caveat.** The flag is easy to see after the fact, because we only draw it on the ones that worked. In real time, many flags dissolve into deeper declines, and buying a strong stock after a sharp rise means you are entering after much of the move, with a stop that may be far away. A sharp run-up can also be driven by news that is already priced in.

If a stop must be very far to avoid ordinary noise, the position needs to be small, otherwise the trade risks too much. Treat any pattern as a guide to where your idea would be wrong, not as a prediction.`,
    howToSpot: ['A strong, near-vertical advance (the pole) on rising volume', 'A short consolidation that tilts gently down or sideways', 'Volume that dries up during the flag', 'A breakout above the flag\'s upper edge, ideally with volume returning', 'A flag that lasts a few days to a few weeks, not months'],
    failureMode: 'Price breaks below the flag instead of above it, turning the pause into a reversal, or breaks out briefly and falls back. Buying the breakout late near a short-term high leaves little room before a stop.'
  },
  'PAT-004': {
    summary: 'A rounded base followed by a small pullback, read as a pause before a possible breakout.',
    bodyMd: `The **cup and handle** is a bullish continuation shape popularised by investor William O'Neil. Price falls, curves back up in a rounded "U" shape (the cup) to near its previous high, then pulls back slightly (the handle) before a possible breakout above that high.

The theory is that the rounded base reflects sellers gradually running out, and the handle shakes out the last impatient holders before a move higher. O'Neil's method pairs the pattern with other conditions, such as strong company earnings.

**Honest caveat.** The pattern takes weeks or months to form, so you have lots of time to convince yourself you see it. Cups come in many shapes: V-shaped ones, overly deep ones, and ones with no clear handle are all called cup and handle by some people. Because the definition is loose, it is hard to test objectively, and outcomes vary a great deal across different markets and years.

It is a reminder that patience around a base can matter, but it is not evidence by itself that the stock will rise. Any decision should rest on a stop level and a position size you can accept losing.`,
    howToSpot: ['A rounded, U-shaped decline and recovery rather than a sharp V', 'Price recovering most of the way back to the prior high', 'A short, shallow pullback forming the handle, usually in the upper half of the cup', 'Volume lower during the handle and higher on the breakout', 'A breakout above the handle\'s high or the cup\'s rim'],
    failureMode: 'Price fails at the rim, drifts down or breaks below the handle, and the supposed base becomes a longer decline. Breakouts can also be false: price pokes above, then falls back inside the pattern.'
  },
  'PAT-005': {
    summary: 'Converging trendlines show a tightening range that must eventually break, though the direction is uncertain.',
    bodyMd: `**Wedges and triangles** form when price swings get smaller and the highs and lows converge between two trendlines.

- **Ascending triangle:** a flat top with rising lows, often read as bullish
- **Descending triangle:** a flat bottom with falling highs, often read as bearish
- **Symmetrical triangle:** highs fall and lows rise, with no built-in direction
- **Rising and falling wedges:** both lines slope the same way, narrowing; a rising wedge is often read as bearish, a falling wedge as bullish

The idea is that tightening ranges signal a build-up of pressure, and a break of one trendline releases it, sometimes with a larger move.

**Honest caveat.** The "usual" direction fails often. An ascending triangle can break down, and a falling wedge can keep falling. Trendlines are drawn by eye, and moving them by a few candles changes the pattern. Breakouts also frequently fake out: price pierces a line, then returns inside the pattern.

The practical value is modest: a tight range gives a clear place for a stop just outside the pattern. If that stop is hit, accept it and move on, rather than adding to the position or revenge trading.`,
    howToSpot: ['At least two touches on each of the two trendlines', 'Price swings getting visibly smaller as the lines converge', 'Volume often declining as the pattern tightens', 'A close beyond one of the lines, ideally before the apex where the lines meet', 'A flat edge (triangles) or both lines tilting the same way (wedges)'],
    failureMode: 'A false breakout: price pierces a trendline, pulls in traders, then snaps back and breaks the other way. Direction assumed from the textbook name is wrong a large share of the time.'
  }
}

export interface ProfileContent { bodyMd: string; threeLessons: [string, string, string]; pullQuote: string; quoteSource: string; quoteConfidence: 'verified' | 'widely-attributed' }

export const PROFILE_CONTENT: Record<string, ProfileContent> = {
  'PRO-001': {
    bodyMd: `Jesse Livermore was born in 1877 in Massachusetts and left school young to work as a board boy, chalking prices at a Boston brokerage. He began trading in his teens and became known in the early 1900s as the "Boy Plunger".

He is best known for his large short positions during the Panic of 1907 and again around the 1929 crash, which were reported to have made him a fortune. He was also known for losing fortunes, and he went bankrupt more than once, including in the 1930s.

His reputation has been shaped heavily by Edwin Lefevre's book *Reminiscences of a Stock Operator* (1923), a **fictionalised account** inspired by Livermore's life, with the main character renamed Larry Livingston. Details in it should not be treated as strict biography.

Livermore died by suicide in November 1940 in New York, after years of financial and personal difficulty.

His story is useful as a warning as much as an inspiration. His successes involved big, concentrated bets, and so did his failures. Treat the legend with caution: survivorship and storytelling make some moments look cleaner than the full record supports.`,
    threeLessons: ['Big concentrated bets can create large wins and equally large wipe-outs.', 'Making money does not protect you from losing it again without risk rules.', 'Be wary of legends told through fiction; the story is not the whole record.'],
    pullQuote: 'It never was my thinking that made the big money for me. It always was my sitting.',
    quoteSource: 'Reminiscences of a Stock Operator (Edwin Lefevre, 1923), a fictionalised account; the line is spoken by the narrator, not documented as Livermore\'s own words',
    quoteConfidence: 'widely-attributed'
  },
  'PRO-002': {
    bodyMd: `Warren Buffett was born in Omaha, Nebraska, in 1930. He studied under Benjamin Graham at Columbia Business School and later worked for Graham's firm before starting an investment partnership in 1956.

In the 1960s he took control of Berkshire Hathaway, then a struggling textile company, and gradually turned it into a holding company. Insurance became central to its model: premiums paid by customers could be invested before claims were due. Berkshire went on to own businesses outright, such as GEICO, and large shares of public companies.

Buffett is known for his annual shareholder letters, which explain his thinking in plain language, and for his emphasis on buying understandable businesses at sensible prices and holding them for long periods. He has lived modestly and pledged most of his fortune to philanthropy, mainly through the Gates Foundation and family foundations.

In 2025 he announced that Greg Abel would succeed him as Berkshire's chief executive.

A fair reading: his approach rewards patience, and it required decades and the ability to withstand large drawdowns. His record does not show that copying his picks, or his results, is easy for a beginner.`,
    threeLessons: ['Buy businesses you can understand, and think in years rather than days.', 'Patience and low costs compound; frequent trading works against that.', 'Staying calm when others panic is easier when your positions are not oversized.'],
    pullQuote: 'Be fearful when others are greedy, and be greedy when others are fearful.',
    quoteSource: 'Warren Buffett, op-ed "Buy American. I Am.", The New York Times, 16 October 2008',
    quoteConfidence: 'verified'
  },
  'PRO-003': {
    bodyMd: `George Soros was born in Budapest in 1930. As a teenager he survived the Nazi occupation of Hungary, and in 1947 he moved to London, where he studied at the London School of Economics. He later moved to the United States and worked in finance.

In 1969 he helped set up the fund that became the Quantum Fund, which achieved strong reported returns over the following decades. His hedge fund business is best remembered for the trade of September 1992. Britain was in the European Exchange Rate Mechanism, which required the pound to stay within a band against the German mark. Soros's fund built a very large short position in sterling, betting the pound could not hold. On 16 September 1992, "Black Wednesday", Britain left the ERM, and the fund was reported to have made roughly a billion dollars. Stanley Druckenmiller, who ran the fund day to day, played a key part in the trade.

Soros has also written about **reflexivity**, the idea that market prices and participants' beliefs influence one another, in *The Alchemy of Finance* (1987). He later became a major philanthropist through the Open Society Foundations.

His career shows the power of a well-researched, large bet, but also that such bets require deep resources, and most traders do not have them.`,
    threeLessons: ['Beliefs and prices can feed on each other, which creates both bubbles and sudden breaks.', 'Conviction paid off in 1992 only because the position was well researched and actively managed.', 'Be willing to change your mind quickly when the facts change.'],
    pullQuote: 'It\'s not whether you\'re right or wrong, but how much money you make when you\'re right and how much you lose when you\'re wrong.',
    quoteSource: 'Commonly attributed to George Soros; original source unclear',
    quoteConfidence: 'widely-attributed'
  },
  'PRO-004': {
    bodyMd: `Ray Dalio was born in 1949 in New York. He started trading as a young man, and in 1975 founded Bridgewater Associates, working at first from his apartment. It grew into one of the world's largest hedge fund firms.

Dalio often tells the story of his 1982 mistake. He publicly predicted that Mexico's debt problems could trigger a severe economic crisis, and he took a position accordingly. The crisis he expected did not arrive, and markets rallied. He lost heavily, had to let staff go, and by his own account had to borrow money from his father to keep going.

He has described that experience as a turning point. It pushed him to value humility, to seek out people who disagree with him, and to build systematic, tested decision rules instead of relying on gut conviction.

Bridgewater later became known for diversified approaches such as the All Weather portfolio, designed to hold up across different economic conditions, and for its distinctive culture of radical transparency. Dalio set out his philosophy in *Principles* (2017). His methods and workplace culture have both drawn praise and criticism.

His story shows that even skilled investors can be badly wrong, and that survival and learning matter more than being right once.`,
    threeLessons: ['Even highly confident, well-informed forecasts can be wrong; avoid betting everything on one view.', 'Write down rules and test them rather than trusting gut feeling alone.', 'Treat painful mistakes as material for learning, not as proof you should quit or double down.'],
    pullQuote: 'Pain + Reflection = Progress.',
    quoteSource: 'Ray Dalio, Principles (2017)',
    quoteConfidence: 'verified'
  },
  'PRO-005': {
    bodyMd: `Stanley Druckenmiller was born in 1953 in Pittsburgh. He began his career in the late 1970s as an analyst and in 1981 founded Duquesne Capital Management, which he ran for nearly three decades before closing it to outside investors in 2010. Duquesne was widely reported to have delivered strong returns without a single losing year.

From 1988 to 2000 he also served as lead portfolio manager of George Soros's Quantum Fund. During this period he worked with Soros on the September 1992 trade against the British pound. Druckenmiller is widely credited with urging Soros to take a much larger position than originally planned once the case looked strong.

He is known for focusing on liquidity, central bank policy, and the economic cycle, for concentrating on his best ideas when the evidence was strong, and for cutting losing positions quickly. He has also spoken openly about his own mistakes, including losses during the late-1990s technology bubble.

He later converted Duquesne into a family office managing his own money, and he is also known for philanthropy.

For a beginner, the useful part is not copying his trades. His record rests on skill, years of experience, and risk limits, and a few conviction bets succeeded only because they sat inside a framework that protected him when he was wrong.`,
    threeLessons: ['Protect capital first; big gains come when you still have capital to deploy.', 'Size up only when evidence is strong, and cut losses quickly when it is not.', 'Admit mistakes openly and learn from them, even after great successes.'],
    pullQuote: 'The way to build superior long-term returns is through preservation of capital and home runs.',
    quoteSource: 'Attributed to Stanley Druckenmiller, from an interview in Jack Schwager\'s The New Market Wizards (1992); exact wording as commonly quoted',
    quoteConfidence: 'widely-attributed'
  }
}
