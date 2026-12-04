import { Match } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { synthTemplates } from "./test-support.ts";

type Alarm = {
  Properties: {
    MetricName: string;
    Namespace: string;
    AlarmActions: unknown[];
    OKActions?: unknown[];
    TreatMissingData?: string;
  };
};

function alarmsOf(template: ReturnType<typeof synthTemplates>["staging"]) {
  return Object.values(template.findResources("AWS::CloudWatch::Alarm")) as Alarm[];
}

describe("environment alarms", () => {
  it.each(["staging", "production"] as const)(
    "watches the %s server, database and health check",
    (name) => {
      const alarms = alarmsOf(synthTemplates()[name]);
      const watched = alarms.map(
        (alarm) => `${alarm.Properties.Namespace}/${alarm.Properties.MetricName}`,
      );
      expect(watched.sort()).toEqual(
        [
          "AWS/EC2/StatusCheckFailed",
          "AWS/EC2/CPUUtilization",
          "AWS/RDS/CPUUtilization",
          "AWS/RDS/FreeStorageSpace",
          `acme/${name}/HealthCheckFailed`,
        ].sort(),
      );
    },
  );

  it("sends every alarm to the shared SNS topic", () => {
    const { staging } = synthTemplates();
    for (const alarm of alarmsOf(staging)) {
      expect(JSON.stringify(alarm.Properties.AlarmActions)).toMatch(/Fn::ImportValue.*AlarmTopic/);
      expect(JSON.stringify(alarm.Properties.OKActions)).toMatch(/AlarmTopic/);
    }
  });

  it("counts failed health checks from the instance's log group and alarms when checks stop", () => {
    const { staging } = synthTemplates();
    staging.hasResourceProperties("AWS::Logs::MetricFilter", {
      FilterPattern: '"FAIL"',
      LogGroupName: { Ref: Match.stringLikeRegexp("^HealthCheckLogs") },
      MetricTransformations: [
        {
          MetricName: "HealthCheckFailed",
          MetricNamespace: "acme/staging",
          MetricValue: "1",
          DefaultValue: 0,
        },
      ],
    });
    const health = alarmsOf(staging).find((a) => a.Properties.MetricName === "HealthCheckFailed");
    expect(health?.Properties.TreatMissingData).toBe("breaching");
  });
});
