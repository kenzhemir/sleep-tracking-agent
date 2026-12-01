1. can a cloudflare worker host a telegram bot?
2. I probably should specify path for webhook?
3. so I have this agent with durable object, how do I route webhooks in cloudflare worker file? I guess i don't need durable object for that, I need something else right?
4. from there how can i ask something from an agent inside my durable object? do i need to just send request to self under agent route or i can pass the message internally?
5. how can i access secrets in my worker?
6. how to declare secrets in wrangler
7. no i mean in wrangler file so that the types are generated
8. i assume cloudflare request body is a stream that i need to parse to json, what's the easiest way to do it in typescript?
9. `let harness = await env.Assistant.getByName("sleepy-bot").harness; let prompt: string = ...; let result = harness.prompt(prompt)` — _"I get an error here that type instantiation potenally deep and infinite"_
10. `(method) prompt(input: string | (TextContent | ImageContent)[], options?: { ... }): Promise<...> & Pick<...>`
11. `routeAgentRequest` implementation — _"see it's not stubbing"_
12. _"It doesn't work, see `$metadata.error: The RPC receiver does not implement the method "harness"`."_
13. how do i declare a tool for "sendmessagetotelegram" function
14. sometimes i receive duplicate messages from the bot, why is that?
15. write a sample sleep tracker skill for an agent that would store the sleeping log into sleeplog.csv file

### Review & Hardening (Coding Assistant)

15. Cross check this repository against these requirements for senior SWE application in Cloudflare (...)
16. Can you address all of the issues you've found?
