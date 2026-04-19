import { Router, type IRouter } from "express";
import healthRouter from "./health";
import promptRouter from "./prompt";
import adminRouter from "./admin";
import analyticsRouter from "./analytics";

const router: IRouter = Router();

router.use(healthRouter);
router.use(promptRouter);
router.use(adminRouter);
router.use(analyticsRouter);

export default router;
