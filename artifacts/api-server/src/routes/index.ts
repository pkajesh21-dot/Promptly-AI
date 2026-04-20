import { Router, type IRouter } from "express";
import healthRouter from "./health";
import promptRouter from "./prompt";
import adminRouter from "./admin";
import analyticsRouter from "./analytics";
import daisyRouter from "./daisy";

const router: IRouter = Router();

router.use(healthRouter);
router.use(promptRouter);
router.use(adminRouter);
router.use(analyticsRouter);
router.use(daisyRouter);

export default router;
