import { NextResponse } from "next/server";
import { connect } from "@/dbconfig/dbconfig";
import MealPlan from "@/models/MealPlan";
import { getDataFromToken } from "@/helpers/getDataFromToken";

export async function GET(req) {
  try {
    await connect();

    const userId = await getDataFromToken(req);
    if (!userId) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    // Fetch latest meal plan for the user
    const mealPlan = await MealPlan.findOne({ userId }).sort({ createdAt: -1 });

    if (!mealPlan) {
      return NextResponse.json({ success: false, message: "No meal plan found." }, { status: 404 });
    }

    if (!mealPlan.meals || mealPlan.meals.length === 0) {
      return NextResponse.json({ success: false, message: "Meal plan has no meals." }, { status: 404 });
    }

    // Function to sum nutrition data for a meal
    const sumNutritionData = (items, mealTitle) => {
      const merged = items.reduce((acc, item) => {
        Object.keys(item).forEach((key) => {
          if (typeof item[key] === "number") {
            acc[key] = (acc[key] || 0) + item[key];
          }
        });
        return acc;
      }, {});

      return { mealTitle, nutrition: merged };
    };

    // Process each meal
    const nutritionResults = await Promise.all(
      mealPlan.meals.map(async (meal) => {
        if (!meal.title) {
          return { mealTitle: "Unknown", success: false, message: "Meal title missing" };
        }

        const apiRes = await fetch(
          `https://api.calorieninjas.com/v1/nutrition?query=${encodeURIComponent(meal.title)}`,
          { headers: { "X-Api-Key": process.env.CALORIENINJAS_API_KEY } }
        );

        if (!apiRes.ok) {
          return { mealTitle: meal.title, success: false, message: "Failed to fetch data" };
        }

        const { items } = await apiRes.json();
        if (!items || items.length === 0) {
          return { mealTitle: meal.title, success: false, message: "No nutritional data found" };
        }

        // Sum the values if multiple items exist
        const mergedData = sumNutritionData(items, meal.title);
        // console.log(mergedData);

        return mergedData;
      })
    );

    return NextResponse.json({ success: true, meals: nutritionResults }, { status: 200 });

  } catch (error) {
    console.error("Error fetching nutrition data:", error);
    return NextResponse.json({ success: false, message: "Internal Server Error" }, { status: 500 });
  }
}