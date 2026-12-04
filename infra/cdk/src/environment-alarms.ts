import { Duration, Size } from "aws-cdk-lib";
import {
  Alarm,
  ComparisonOperator,
  Metric,
  type MetricProps,
  TreatMissingData,
} from "aws-cdk-lib/aws-cloudwatch";
import { SnsAction } from "aws-cdk-lib/aws-cloudwatch-actions";
import type { Instance } from "aws-cdk-lib/aws-ec2";
import { FilterPattern, type LogGroup, MetricFilter } from "aws-cdk-lib/aws-logs";
import type { DatabaseInstance } from "aws-cdk-lib/aws-rds";
import type { ITopic } from "aws-cdk-lib/aws-sns";
import type { Construct } from "constructs";
import { healthCheckFailure } from "./instance-user-data.ts";

export interface EnvironmentAlarmsProps {
  /** e.g. `boilerplate-staging`; prefixes alarm names. */
  namePrefix: string;
  /** Namespace for the custom health-check metric. */
  metricNamespace: string;
  instance: Instance;
  database: DatabaseInstance;
  healthCheckLogGroup: LogGroup;
  topic: ITopic;
}

/** Server, database and health-check alarms for one environment, all notifying `topic`. */
export function addEnvironmentAlarms(scope: Construct, props: EnvironmentAlarmsProps) {
  const { namePrefix, instance, database, topic } = props;
  const action = new SnsAction(topic);
  const instanceMetric = (metricName: string, statistic: string) =>
    new Metric({
      namespace: "AWS/EC2",
      metricName,
      statistic,
      period: Duration.minutes(5),
      dimensionsMap: { InstanceId: instance.instanceId },
    });

  const alarm = (
    id: string,
    description: string,
    metric: Metric,
    options: {
      threshold: number;
      evaluationPeriods: number;
      comparisonOperator: ComparisonOperator;
      treatMissingData?: TreatMissingData;
    },
  ) => {
    const created = new Alarm(scope, id, {
      alarmName: `${namePrefix}-${id}`,
      alarmDescription: description,
      metric,
      treatMissingData: TreatMissingData.MISSING,
      ...options,
    });
    created.addAlarmAction(action);
    created.addOkAction(action);
    return created;
  };

  alarm(
    "instance-status-check",
    "The app server failed an EC2 status check",
    instanceMetric("StatusCheckFailed", "Maximum"),
    {
      threshold: 1,
      evaluationPeriods: 2,
      comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
    },
  );
  alarm(
    "instance-cpu",
    "App server CPU above 80% for 15 minutes",
    instanceMetric("CPUUtilization", "Average"),
    {
      threshold: 80,
      evaluationPeriods: 3,
      comparisonOperator: ComparisonOperator.GREATER_THAN_THRESHOLD,
    },
  );
  alarm(
    "database-cpu",
    "Database CPU above 80% for 15 minutes",
    database.metricCPUUtilization({ period: Duration.minutes(5) }),
    {
      threshold: 80,
      evaluationPeriods: 3,
      comparisonOperator: ComparisonOperator.GREATER_THAN_THRESHOLD,
    },
  );
  alarm(
    "database-free-storage",
    "Database free storage below 2 GiB",
    database.metricFreeStorageSpace({ period: Duration.minutes(5), statistic: "Minimum" }),
    {
      threshold: Size.gibibytes(2).toBytes(),
      evaluationPeriods: 1,
      comparisonOperator: ComparisonOperator.LESS_THAN_THRESHOLD,
    },
  );

  // The instance logs OK or FAIL once a minute (see instance-user-data.ts).
  const healthMetric: MetricProps = {
    namespace: props.metricNamespace,
    metricName: "HealthCheckFailed",
    statistic: "Maximum",
    period: Duration.minutes(1),
  };
  new MetricFilter(scope, "HealthCheckFailures", {
    logGroup: props.healthCheckLogGroup,
    filterPattern: FilterPattern.literal(`"${healthCheckFailure}"`),
    metricNamespace: healthMetric.namespace,
    metricName: healthMetric.metricName,
    metricValue: "1",
    defaultValue: 0,
  });
  alarm(
    "health-check",
    "GET /api/health through Nginx failed for 3 minutes, or the instance stopped reporting",
    new Metric(healthMetric),
    {
      threshold: 1,
      evaluationPeriods: 3,
      comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      // No reports at all (instance down, timer broken) counts as failing.
      treatMissingData: TreatMissingData.BREACHING,
    },
  );
}
