using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using YtAuto.Core.Domain;
using YtAuto.Core.Script;
using YtAuto.Infrastructure.Gemini;

namespace YtAuto.Tests;

/// <summary>
/// Faktlar qoidalari har ssenariy so'rovida doimiy systemInstruction bo'lib boradi (prompt o'zgartirilsa ham),
/// aynan bir xil matnda (implicit kesh uchun), Gemma'da esa foydalanuvchi matni boshiga qo'yiladi.
/// </summary>
public class GeminiFactRulesTests
{
    private sealed class Capture : HttpMessageHandler
    {
        public readonly List<JsonNode> Bodies = new();
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken ct)
        {
            Bodies.Add(JsonNode.Parse(await req.Content!.ReadAsStringAsync(ct))!);
            var script = new JsonObject { ["youtube_title"] = "Why water boils", ["subtitle_text"] = TestScript.Narration }.ToJsonString();
            var body = new JsonObject
            {
                ["candidates"] = new JsonArray(new JsonObject
                {
                    ["content"] = new JsonObject { ["parts"] = new JsonArray(new JsonObject { ["text"] = script }) },
                    ["finishReason"] = "STOP",
                }),
                ["usageMetadata"] = new JsonObject { ["promptTokenCount"] = 5000, ["cachedContentTokenCount"] = 4096, ["candidatesTokenCount"] = 300 },
            };
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json") };
        }
    }

    private static ScriptRequest Req(string model, string topic = "Why water boils") => new()
    {
        Topic = topic, PromptTemplate = "My own edited prompt about {topic}", Model = model, Models = new[] { model }, UseSearchGrounding = false,
    };

    [Fact]
    public async Task ScriptRequest_AlwaysCarriesFactRules_AsFirstSystemInstruction()
    {
        var cap = new Capture();
        var gen = new GeminiScriptGenerator(new MemSecrets(), new HttpClient(cap)) { RemoteKeys = () => new[] { "K" } };
        var log = new NullLog();
        await gen.GenerateAsync(Req("gemini-2.5-flash"), log, CancellationToken.None);
        await gen.GenerateAsync(Req("gemini-2.5-flash", "Why the sky is blue"), log, CancellationToken.None);

        Assert.Equal(2, cap.Bodies.Count);
        foreach (var b in cap.Bodies)
        {
            Assert.Equal("systemInstruction", ((JsonObject)b).First().Key); // so'rov boshida
            Assert.Equal(DefaultPrompts.SystemRules, b["systemInstruction"]!["parts"]![0]!["text"]!.GetValue<string>());
            Assert.Contains("My own edited prompt", b["contents"]![0]!["parts"]![0]!["text"]!.GetValue<string>()); // foydalanuvchi prompti o'zgarmaydi
        }
        // Ikki xil mavzuda ham qoidalar aynan bir xil (kesh uchun barqaror boshlanish).
        Assert.Equal(cap.Bodies[0]["systemInstruction"]!.ToJsonString(), cap.Bodies[1]["systemInstruction"]!.ToJsonString());
        Assert.Contains(log.Lines, l => l.Contains("4096") && l.Contains("kesh"));
    }

    [Fact]
    public void FactRules_ContainEveryRequiredRule()
    {
        foreach (var rule in new[]
        {
            "verifiable facts", "reliable sources", "Do not invent statistics, events, quotes, or historical details",
            "misleading claims, defamation, and unsupported accusations", "Distinguish facts from opinions",
            "economic explanations with the necessary context", "illegal or harmful content", "Verify every factual claim before finalizing the script",
        })
            Assert.Contains(rule, DefaultPrompts.FactRules);
    }

    [Fact]
    public void SystemRules_ContainFactAndHookRules()
    {
        Assert.StartsWith(DefaultPrompts.FactRules, DefaultPrompts.SystemRules);
        Assert.EndsWith(DefaultPrompts.HookRules, DefaultPrompts.SystemRules);
        foreach (var rule in new[] { "1-3 seconds", "3-9 words", "curious", "no greeting", "word for word" })
            Assert.Contains(rule, DefaultPrompts.HookRules);
    }

    [Theory]
    [InlineData("Your phone knows where you are. Here is how.", false)]
    [InlineData("What if water could burn? It can.", false)]
    [InlineData("Hello everyone and welcome back to the channel!", true)]
    [InlineData("In this video we will look at GPS.", true)]
    [InlineData("There are many interesting and surprising reasons why water boils at a lower temperature on high mountains. Let's see.", true)]
    public void OpeningProblem_FlagsLongOrGreetingOpenings(string text, bool problem)
    {
        Assert.Equal(problem, HookRule.OpeningProblem(text) is not null);
    }

    [Fact]
    public void Gemma_GetsRulesInline_OthersUnchanged()
    {
        var body = new JsonObject
        {
            ["systemInstruction"] = GeminiScriptGenerator.FactRules(),
            ["contents"] = new JsonArray(new JsonObject { ["role"] = "user", ["parts"] = new JsonArray(new JsonObject { ["text"] = "Write about water." }) }),
        };
        Assert.Same(body, GeminiScriptGenerator.ForModel(body, "gemini-3-flash"));

        var g = GeminiScriptGenerator.ForModel(body, "gemma-4-31b-it");
        Assert.Null(g["systemInstruction"]);
        var parts = (JsonArray)g["contents"]![0]!["parts"]!;
        Assert.Equal(2, parts.Count);
        Assert.StartsWith("Factual accuracy and safety rules", parts[0]!["text"]!.GetValue<string>());
        Assert.Equal("Write about water.", parts[1]!["text"]!.GetValue<string>());
        Assert.NotNull(body["systemInstruction"]); // asl so'rov o'zgarmaydi (keyingi model uchun)
    }
}
